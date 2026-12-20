use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema().rename("floors", "rooms").await?;

    // Indexes keep their old names when a table or column is renamed.
    tx.schema()
        .alter("rooms", |table| {
            table.rename_index("floors_building_id_index", "rooms_building_id_index");
        })
        .await?;

    tx.schema()
        .alter("seats", |table| {
            table.rename_column("floor_id", "room_id");
        })
        .await?;

    tx.schema()
        .alter("seats", |table| {
            table.rename_index("seats_floor_id_is_active_index", "seats_room_id_is_active_index");
        })
        .await
}
