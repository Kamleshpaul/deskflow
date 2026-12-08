use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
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
