use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("memberships", |table| {
            // The location this member books in. Empty (or a deleted location) falls back to
            // the company's first location.
            table
                .foreign_id("location_id")
                .nullable()
                .references("locations")
                .null_on_delete();
        })
        .await
}
