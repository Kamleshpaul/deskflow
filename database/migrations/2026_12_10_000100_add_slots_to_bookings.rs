use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    // Half-day booking is opt-in per company; existing companies keep whole-day booking.
    tx.schema()
        .alter("company_settings", |table| {
            table.boolean("half_day_slots").default(false);
        })
        .await?;

    tx.schema()
        .alter("bookings", |table| {
            table
                .enumeration("slot", ["full_day", "morning", "afternoon"])
                .default("full_day");
        })
        .await?;

    // Rows written before slots existed reserved the whole day.
    tx.query("UPDATE bookings SET slot = 'full_day' WHERE slot IS NULL")
        .statement()
        .await?;

    // Slots narrow the old whole-day partial unique indexes: a seat and a user may now
    // hold a morning and an afternoon booking on the same date, but never two of a kind.
    // The full-day-versus-half-day conflict cannot be expressed as a unique index, so
    // Booking::book checks it inside the booking transaction.
    tx.query("DROP INDEX IF EXISTS bookings_seat_date_booked_unique")
        .statement()
        .await?;
    tx.query("DROP INDEX IF EXISTS bookings_user_date_booked_unique")
        .statement()
        .await?;
    tx.query(
        "CREATE UNIQUE INDEX bookings_seat_date_slot_booked_unique \
         ON bookings (seat_id, date, slot) WHERE status = 'booked'",
    )
    .statement()
    .await?;
    tx.query(
        "CREATE UNIQUE INDEX bookings_user_date_slot_booked_unique \
         ON bookings (user_id, date, slot) WHERE status = 'booked'",
    )
    .statement()
    .await?;

    Ok(())
}
