use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    // Deleting a location, building, floor or seat that has booking history archives it
    // instead, so past bookings and reports keep their seats and names.
    for table_name in ["locations", "buildings", "floors", "seats"] {
        tx.schema()
            .alter(table_name, |table| {
                table.timestamp("archived_at").nullable();
            })
            .await?;
    }

    Ok(())
}
