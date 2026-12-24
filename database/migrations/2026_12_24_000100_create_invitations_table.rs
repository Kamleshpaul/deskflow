use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("invitations", |table| {
            table.id();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.string("email");
            table.enumeration("role", ["admin", "user"]).default("user");
            table.string("token").unique();
            table.timestamp("expires_at");
            table.timestamp("sent_at").nullable();
            table.text("send_error").nullable();
            table.timestamps();

            table.unique(["company_id", "email"]);
        })
        .await
}
