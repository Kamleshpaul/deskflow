use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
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
