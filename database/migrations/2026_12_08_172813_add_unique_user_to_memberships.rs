use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("memberships", |table| {
            table.unique(["user_id"]);
        })
        .await
}
