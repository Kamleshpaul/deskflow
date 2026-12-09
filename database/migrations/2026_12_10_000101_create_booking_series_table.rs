use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("booking_series", |table| {
            table.id();
            table.foreign_id("company_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.foreign_id("seat_id").constrained().cascade_on_delete();
            table
                .enumeration("slot", ["full_day", "morning", "afternoon"])
                .default("full_day");
            // Monday is bit 0, Sunday is bit 6, like company_settings.allowed_weekdays.
            table.integer("weekdays");
            table.date("starts_on");
            table.date("ends_on");
            table.timestamp("cancelled_at").nullable();
            table.timestamps();

            table.index(["company_id", "user_id"]);
            table.index(["seat_id"]);
        })
        .await
}
