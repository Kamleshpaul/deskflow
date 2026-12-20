#![allow(dead_code)]

use app::models::{
    Building, Company, CompanySettings, Location, Membership, Role, Room, Seat, SeatKind, User, weekdays,
};
use laravel::db::Json;
use laravel::model::{create, update};
use laravel::time::{Dates, ToSpan, civil::Date, today};

pub struct Demo {
    pub company: Company,
    pub admin: User,
    pub member: User,
    pub room: Room,
    pub seats: Vec<Seat>,
}

pub async fn demo() -> laravel::Result<Demo> {
    let company = create!(Company {
        name: "Acme",
        slug: "acme",
        invite_code: "ACME-DEMO",
        timezone: "UTC",
    })
    .await?;

    create!(CompanySettings {
        company: &company,
        max_days_ahead: 30,
        allowed_weekdays: weekdays::WEEKDAYS,
        allow_past: false,
    })
    .await?;

    let admin = User::factory().create().await?;
    let member = User::factory().create().await?;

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
    })
    .await?;

    let building = create!(Building {
        location: &location,
        name: "HQ",
    })
    .await?;

    let room = create!(Room {
        building: &building,
        name: "Main room",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    let seats = create!([
        Seat {
            room: &room,
            label: "A-01",
            kind: SeatKind::Desk,
            x: 10.0,
            y: 10.0,
            w: 8.0,
            h: 6.0,
            amenities: Json(Vec::new()),
        },
        Seat {
            room: &room,
            label: "A-02",
            kind: SeatKind::Desk,
            x: 28.0,
            y: 10.0,
            w: 8.0,
            h: 6.0,
            amenities: Json(Vec::new()),
        },
        Seat {
            room: &room,
            label: "A-03",
            kind: SeatKind::Standing,
            x: 46.0,
            y: 10.0,
            w: 8.0,
            h: 6.0,
            amenities: Json(Vec::new()),
        },
    ])
    .await?;

    Ok(Demo {
        company,
        admin,
        member,
        room,
        seats,
    })
}

pub fn next_weekday(offset: i64) -> Date {
    let mut date = today().plus(offset.days());

    while !date.is_weekday() {
        date = date.plus(1.day());
    }

    date
}

pub async fn join(company: &Company, user: &User, role: Role) -> laravel::Result<Membership> {
    create!(Membership { company, user, role }).await
}

pub async fn allow_domains(company: &mut Company, domains: &[&str]) -> laravel::Result<()> {
    let domains = domains.iter().map(|domain| (*domain).to_owned()).collect();

    update!(company {
        allowed_email_domains: Json(domains)
    })
    .await
}
