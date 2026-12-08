use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("bookings", |table| {
            table.id();
            table.foreign_id("seat_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.date("date");
            table.enumeration("status", ["booked", "cancelled"]).default("booked");
            table.timestamps();

            table.index(["company_id", "date"]);
            table.index(["user_id", "date"]);
        })
        .await?;

    // Partial unique indexes: only an active booking reserves a seat or a user's day.
    // A cancelled booking must not block re-booking, so the status is part of the predicate.
    tx.query(
        "CREATE UNIQUE INDEX bookings_seat_date_booked_unique \
         ON bookings (seat_id, date) WHERE status = 'booked'",
    )
    .statement()
    .await?;

    tx.query(
        "CREATE UNIQUE INDEX bookings_user_date_booked_unique \
         ON bookings (user_id, date) WHERE status = 'booked'",
    )
    .statement()
    .await?;

    Ok(())
}
