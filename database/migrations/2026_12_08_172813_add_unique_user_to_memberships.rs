use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("memberships", |table| {
            table.unique(["user_id"]);
        })
        .await
}
