use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("buildings", |table| {
            table.id();
            table.foreign_id("location_id").constrained().cascade_on_delete();
            table.string("name");
            table.string("address").nullable();
            table.timestamps();
        })
        .await
}
