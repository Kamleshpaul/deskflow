use laravel::db::{Json, seeder};
use laravel::model::create;

use crate::models::{
    Building, Company, CompanySettings, Floor, Location, Membership, Role, Seat, SeatKind, User, weekdays,
};

mod demo;

#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    let admin = create!(User::factory() {
        name: "Demo Admin",
        email: "admin@demo.test",
    })
    .await?;

    let member = create!(User::factory() {
        name: "Demo User",
        email: "user@demo.test",
    })
    .await?;

    let company = create!(Company {
        name: "Acme",
        slug: "acme",
        invite_code: "ACME-DEMO",
        timezone: "Europe/Berlin",
    })
    .await?;

    create!(CompanySettings {
        company: &company,
        max_days_ahead: 30,
        allowed_weekdays: weekdays::WEEKDAYS,
        allow_past: false,
    })
    .await?;

    create!([
        Membership {
            company: &company,
            user: &admin,
            role: Role::Admin,
        },
        Membership {
            company: &company,
            user: &member,
            role: Role::User,
        },
    ])
    .await?;

    let location = create!(Location {
        company: &company,
        name: "Berlin",
        address: Some("Alexanderplatz 1, 10178 Berlin".to_string()),
        timezone: "Europe/Berlin",
    })
    .await?;

    let building = create!(Building {
        location: &location,
        name: "HQ",
        address: Some("Alexanderplatz 1, 10178 Berlin".to_string()),
    })
    .await?;

    let ground = create!(Floor {
        building: &building,
        name: "Ground floor",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    let upper = create!(Floor {
        building: &building,
        name: "First floor",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    seed_seats(&ground, "G").await?;
    seed_seats(&upper, "F").await?;

    demo::seed_extras(&company, &admin, &member, &[ground, upper]).await?;

    Ok(())
}

async fn seed_seats(floor: &Floor, prefix: &str) -> laravel::Result<()> {
    for row in 0..3 {
        for column in 0..5 {
            let number = row * 5 + column + 1;
            create!(Seat {
                floor,
                label: format!("{prefix}-{number:02}"),
                kind: if row == 2 { SeatKind::Standing } else { SeatKind::Desk },
                x: 10.0 + column as f64 * 17.0,
                y: 15.0 + row as f64 * 25.0,
                w: 8.0,
                h: 6.0,
                amenities: Json(vec!["monitor".to_string(), "dock".to_string()]),
            })
            .await?;
        }
    }

    Ok(())
}
