use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    // Each building keeps its own IANA timezone: "today" and every booking's start and end
    // come from the building the seat is in.
    tx.schema()
        .alter("buildings", |table| {
            table.string("timezone").default("UTC");
        })
        .await?;

    // A building starts in the timezone its location used to carry.
    tx.query(
        "UPDATE buildings SET timezone = \
         (SELECT locations.timezone FROM locations WHERE locations.id = buildings.location_id)",
    )
    .statement()
    .await?;

    tx.schema()
        .alter("locations", |table| {
            table.drop_column("timezone");
        })
        .await
}
