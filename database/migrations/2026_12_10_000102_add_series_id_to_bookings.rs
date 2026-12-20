use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("bookings", |table| {
            // Deleting a series (only done when it booked nothing) leaves its bookings alone.
            table
                .foreign_id("series_id")
                .nullable()
                .references("booking_series")
                .null_on_delete();
            table.index(["series_id"]);
        })
        .await
}
