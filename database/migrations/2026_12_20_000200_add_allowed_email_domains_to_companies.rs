use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("companies", |table| {
            // An empty list allows every domain.
            table.json("allowed_email_domains").default("[]");
        })
        .await
}
