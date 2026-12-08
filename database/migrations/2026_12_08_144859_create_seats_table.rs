use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("seats", |table| {
            table.id();
            table.foreign_id("floor_id").constrained().cascade_on_delete();
            table.string("label");
            table.enumeration("kind", ["desk", "standing", "room"]).default("desk");
            // Seat geometry is a percentage of the floor plan, so it scales with the image.
            table.float("x");
            table.float("y");
            table.float("w");
            table.float("h");
            table.float("rotation").default(0.0);
            table.json("amenities").default("[]");
            table.boolean("is_active").default(true);
            table.timestamps();

            table.index(["floor_id", "is_active"]);
        })
        .await
}
