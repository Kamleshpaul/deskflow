use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("floors", |table| {
            table.id();
            table.foreign_id("building_id").constrained().cascade_on_delete();
            table.string("name");
            table.integer("level").default(0);
            table.string("plan_path").nullable();
            table.float("plan_width").default(100.0);
            table.float("plan_height").default(100.0);
            table.timestamps();
        })
        .await
}
