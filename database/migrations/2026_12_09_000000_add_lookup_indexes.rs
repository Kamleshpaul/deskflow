use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    // Foreign keys are not indexed automatically on SQLite, so tenant walks and filters
    // through location -> building -> floor -> seat were scanning whole tables.
    tx.schema()
        .alter("locations", |table| {
            table.index(["company_id"]);
        })
        .await?;

    tx.schema()
        .alter("buildings", |table| {
            table.index(["location_id"]);
        })
        .await?;

    tx.schema()
        .alter("floors", |table| {
            table.index(["building_id"]);
        })
        .await?;

    tx.schema()
        .alter("bookings", |table| {
            // Serves the company/date/status filters used by the dashboard, floor map, and
            // admin list; the two-column index it replaces is a prefix of this one.
            table.index(["company_id", "date", "status"]);
            table.drop_index("bookings_company_id_date_index");
        })
        .await
}
