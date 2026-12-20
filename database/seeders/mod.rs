use laravel::db::seeder;
use laravel::model::create;

use crate::models::{Building, Company, CompanySettings, Location, Membership, Role, Room, User, weekdays};

mod demo;
pub mod room_layouts;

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
    })
    .await?;

    let building = create!(Building {
        location: &location,
        name: "HQ",
        address: Some("Alexanderplatz 1, 10178 Berlin".to_string()),
        timezone: "Europe/Berlin",
    })
    .await?;

    let mut ground = create!(Room {
        building: &building,
        name: "Main room",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    let mut upper = create!(Room {
        building: &building,
        name: "Project room",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    room_layouts::seed(&mut ground, room_layouts::Layout::LShape).await?;
    room_layouts::seed(&mut upper, room_layouts::Layout::Horizontal).await?;

    demo::seed_extras(&company, &admin, &member).await?;

    Ok(())
}
