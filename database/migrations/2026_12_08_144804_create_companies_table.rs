use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("companies", |table| {
            table.id();
            table.string("name");
            table.string("slug").unique();
            table.string("invite_code").unique();
            table.string("timezone").default("UTC");
            table.timestamps();
        })
        .await
}
