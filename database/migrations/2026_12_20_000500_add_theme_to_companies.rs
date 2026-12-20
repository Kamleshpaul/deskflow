use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("companies", |table| {
            // Null keeps DeskFlow's own colours.
            table.json("theme").nullable();
        })
        .await
}
