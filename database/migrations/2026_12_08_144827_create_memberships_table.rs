use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("memberships", |table| {
            table.id();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.enumeration("role", ["admin", "user"]).default("user");
            table.timestamps();

            table.unique(["company_id", "user_id"]);
        })
        .await
}
