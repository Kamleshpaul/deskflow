use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("company_settings", |table| {
            table.id();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.integer("max_days_ahead").default(30);
            // Monday is bit 0, so 31 allows Monday through Friday.
            table.integer("allowed_weekdays").default(31);
            table.boolean("allow_past").default(false);
            table.timestamps();

            table.unique(["company_id"]);
        })
        .await
}
