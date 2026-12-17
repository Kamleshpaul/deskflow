use laravel::db::{self, AnyTransaction};
use laravel::time::civil::Date;

use crate::models::BookingSlot;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    // Every booking also stores the exact UTC moments it starts and ends, worked out from its
    // date and slot in the building's timezone. "Upcoming" then means `ends_at` is still ahead,
    // the same wherever the server or the viewer is.
    tx.schema()
        .alter("bookings", |table| {
            table.timestamp("starts_at").nullable();
            table.timestamp("ends_at").nullable();
            table.index(["seat_id", "ends_at"]);
            // Recent activity on the dashboard reads the newest changes per company.
            table.index(["company_id", "updated_at"]);
        })
        .await?;

    let rows = db::query!(
        tx,
        "SELECT bookings.id, bookings.date, bookings.slot, buildings.timezone FROM bookings \
         JOIN seats ON seats.id = bookings.seat_id \
         JOIN floors ON floors.id = seats.floor_id \
         JOIN buildings ON buildings.id = floors.building_id"
    )
    .select()
    .await?;

    for row in rows {
        let id: i64 = row.try_get("id")?;
        let date: Date = row.try_get("date")?;
        let slot: String = row.try_get("slot")?;
        let timezone: String = row.try_get("timezone")?;
        let slot = match slot.as_str() {
            "morning" => BookingSlot::Morning,
            "afternoon" => BookingSlot::Afternoon,
            _ => BookingSlot::FullDay,
        };
        let (starts_at, ends_at) = slot.window(date, &timezone)?;

        db::query!(tx, "UPDATE bookings SET starts_at = {starts_at}, ends_at = {ends_at} WHERE id = {id}")
            .update()
            .await?;
    }

    Ok(())
}
