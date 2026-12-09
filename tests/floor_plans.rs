use std::collections::{HashMap, HashSet};

use app::models::{Building, Company, Floor, Location, Seat};
use app::seeders::{
    self,
    floor_layouts::{self, Layout},
};
use laravel::storage;
use laravel::testing::prelude::*;

/// Reads the width and height from a PNG's IHDR chunk.
fn png_size(bytes: &[u8]) -> (u32, u32) {
    assert_eq!(&bytes[..8], b"\x89PNG\r\n\x1a\n", "not a PNG");

    (
        u32::from_be_bytes(bytes[16..20].try_into().expect("PNG width")),
        u32::from_be_bytes(bytes[20..24].try_into().expect("PNG height")),
    )
}

async fn floor_for(layout: Layout) -> laravel::Result<Floor> {
    let path = format!("floor-plans/{}.png", layout.name());
    let floors = Floor::query().get().await?;

    Ok(floors
        .into_iter()
        .find(|floor| floor.plan_path.as_deref() == Some(path.as_str()))
        .unwrap_or_else(|| panic!("no seeded floor uses {path}")))
}

#[laravel::test]
async fn every_seeded_floor_has_its_plan_image_on_the_public_disk(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    app.seed(seeders::database).await;

    for layout in Layout::ALL {
        let floor = floor_for(layout).await?;
        let plan = floor_layouts::plan(layout);
        let path = floor.plan_path.clone().expect("seeded floors have a plan path");

        disk.assert_exists(&path).await;

        let bytes = storage::disk("public")?.get(&path).await?;
        let (width, height) = png_size(&bytes);
        assert_eq!((width, height), (plan.width, plan.height), "{path} dimensions");
        assert!((2000..=2800).contains(&width), "{path} width {width} outside 2000-2800");
        assert_eq!(floor.plan_width, f64::from(plan.width), "{path} floor width");
        assert_eq!(floor.plan_height, f64::from(plan.height), "{path} floor height");
    }

    let with_plan = Floor::query().filter(Floor::plan_path.is_not_null()).count().await?;
    assert_eq!(with_plan, Layout::ALL.len() as u64, "every demo floor has a plan");

    Ok(())
}

#[laravel::test]
async fn layout_seats_match_their_plan_and_never_overlap(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("public")?;
    app.seed(seeders::database).await;

    for layout in Layout::ALL {
        let floor = floor_for(layout).await?;
        let plan = floor_layouts::plan(layout);
        let seats = Seat::query()
            .filter(Seat::floor_id.eq(floor.id))
            .order_by(Seat::id)
            .get()
            .await?;

        assert_eq!(seats.len(), plan.seats.len(), "{} seat count", layout.name());

        let mut labels = HashSet::new();
        let mut by_label = HashMap::new();
        for seat in &seats {
            assert!(
                labels.insert(seat.label.clone()),
                "{} has duplicate label {}",
                layout.name(),
                seat.label
            );
            assert!(
                (0.0..=100.0).contains(&seat.x)
                    && (0.0..=100.0).contains(&seat.y)
                    && (0.0..=100.0).contains(&seat.w)
                    && (0.0..=100.0).contains(&seat.h)
                    && seat.x + seat.w <= 100.0
                    && seat.y + seat.h <= 100.0,
                "{} seat {} is outside the plan",
                layout.name(),
                seat.label
            );
            by_label.insert(seat.label.clone(), seat);
        }

        for seat in &seats {
            for other in seats.iter().filter(|other| other.id > seat.id) {
                let overlap_x = (seat.x + seat.w).min(other.x + other.w) - seat.x.max(other.x);
                let overlap_y = (seat.y + seat.h).min(other.y + other.h) - seat.y.max(other.y);
                assert!(
                    overlap_x <= 0.0 || overlap_y <= 0.0,
                    "{} seats {} and {} overlap",
                    layout.name(),
                    seat.label,
                    other.label
                );
            }
        }

        for planned in &plan.seats {
            let seat = by_label
                .get(&planned.label)
                .unwrap_or_else(|| panic!("{} is missing seat {}", layout.name(), planned.label));

            assert_eq!(seat.kind, planned.kind, "{} kind", planned.label);
            assert_eq!(seat.is_active, planned.is_active, "{} active flag", planned.label);
            assert!((seat.x - planned.x).abs() < 0.01, "{} x", planned.label);
            assert!((seat.y - planned.y).abs() < 0.01, "{} y", planned.label);
            assert!((seat.w - planned.w).abs() < 0.01, "{} w", planned.label);
            assert!((seat.h - planned.h).abs() < 0.01, "{} h", planned.label);
        }
    }

    Ok(())
}

#[laravel::test]
async fn the_demo_seed_keeps_the_tenant_totals(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("public")?;
    app.seed(seeders::database).await;

    for (slug, total, active) in [("acme", 123, 120), ("globex", 90, 87)] {
        let company = Company::first_where(Company::slug.eq(slug))
            .await?
            .unwrap_or_else(|| panic!("seeded company {slug}"));

        let location_ids = Location::query()
            .filter(Location::company_id.eq(company.id))
            .pluck(Location::id)
            .await?;
        let building_ids = Building::query()
            .filter(Building::location_id.is_in(&location_ids))
            .pluck(Building::id)
            .await?;
        let floor_ids = Floor::query()
            .filter(Floor::building_id.is_in(&building_ids))
            .pluck(Floor::id)
            .await?;
        let seats = Seat::query().filter(Seat::floor_id.is_in(&floor_ids)).get().await?;

        assert_eq!(seats.len(), total, "{slug} seats");
        assert_eq!(
            seats.iter().filter(|seat| seat.is_active).count(),
            active,
            "{slug} active seats"
        );
    }

    Ok(())
}
