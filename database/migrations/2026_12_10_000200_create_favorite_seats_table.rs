use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("favorite_seats", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.foreign_id("seat_id").constrained().cascade_on_delete();
            table.timestamp("created_at");

            // One star per person per seat; the leading user_id also serves "my favorites".
            table.unique(["user_id", "seat_id"]);
            table.index(["seat_id"]);
        })
        .await
}
