use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("company_mail_settings", |table| {
            table.id();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.string("host");
            table.integer("port");
            table.enumeration("encryption", ["tls", "starttls", "none"]);
            table.string("username").nullable();
            // Encrypted, so longer than what was typed.
            table.text("password").nullable();
            table.string("from_address");
            table.string("from_name");
            table.timestamps();

            table.unique(["company_id"]);
        })
        .await
}
