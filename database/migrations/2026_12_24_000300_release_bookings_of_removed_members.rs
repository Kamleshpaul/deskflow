use laravel::db::{self, Transaction};

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    // Removing a member used to leave their upcoming bookings holding seats nobody would use.
    let now = laravel::now().timestamp();

    db::query!(
        tx,
        "UPDATE bookings SET status = 'cancelled' WHERE status = 'booked' AND ends_at > {now} \
         AND NOT EXISTS (SELECT 1 FROM memberships WHERE memberships.user_id = bookings.user_id \
         AND memberships.company_id = bookings.company_id)"
    )
    .update()
    .await?;
    db::query!(
        tx,
        "UPDATE booking_series SET cancelled_at = {now} WHERE cancelled_at IS NULL \
         AND NOT EXISTS (SELECT 1 FROM memberships WHERE memberships.user_id = booking_series.user_id \
         AND memberships.company_id = booking_series.company_id)"
    )
    .update()
    .await?;

    // "One booking a day" counts within a company, so a day someone already spent at their old
    // company doesn't block booking at the new one.
    tx.query("DROP INDEX IF EXISTS bookings_user_date_slot_booked_unique")
        .statement()
        .await?;
    tx.query(
        "CREATE UNIQUE INDEX bookings_company_user_date_slot_booked_unique \
         ON bookings (company_id, user_id, date, slot) WHERE status = 'booked'",
    )
    .statement()
    .await?;

    Ok(())
}
