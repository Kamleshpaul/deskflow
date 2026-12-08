use app::models::{
    Booking, BookingPolicy, Building, Company, CompanyPolicy, Floor, Location, Membership, Seat, User, weekdays,
};
use laravel::testing::prelude::*;
use laravel::time::Weekday;

mod support;

#[laravel::test]
fn weekday_bits_follow_the_monday_first_mask() {
    assert_eq!(weekdays::bit(Weekday::Monday), weekdays::MONDAY);
    assert_eq!(weekdays::bit(Weekday::Sunday), weekdays::SUNDAY);
    assert!(weekdays::allows(weekdays::WEEKDAYS, Weekday::Friday));
    assert!(!weekdays::allows(weekdays::WEEKDAYS, Weekday::Saturday));
    assert!(weekdays::allows(weekdays::ALL, Weekday::Sunday));
}

#[laravel::test]
async fn company_relationships_load(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let company = Company::query()
        .with((Company::memberships, Company::locations, Company::settings))
        .find_or_fail(demo.company.id)
        .await?;

    assert_eq!(company.memberships.len(), 2);
    assert_eq!(company.locations.len(), 1);
    assert_eq!(company.settings.as_ref().expect("settings").max_days_ahead, 30);

    Ok(())
}

#[laravel::test]
async fn the_office_hierarchy_loads(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let seat = Seat::query()
        .with(Seat::floor.with(Floor::building.with(Building::location)))
        .find_or_fail(demo.seats[0].id)
        .await?;

    assert_eq!(seat.floor.id, demo.floor.id);
    assert_eq!(seat.floor.building.location.company_id, demo.company.id);

    Ok(())
}

#[laravel::test]
async fn user_relationships_load(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    let user = User::query()
        .with((User::memberships, User::bookings))
        .find_or_fail(demo.member.id)
        .await?;

    assert_eq!(user.memberships.len(), 1);
    assert_eq!(user.memberships[0].company_id, demo.company.id);
    assert_eq!(user.bookings.len(), 1);

    Ok(())
}

#[laravel::test]
async fn booking_relationships_load(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    let booking = Booking::book(&demo.member, &demo.seats[0], date).await?;

    let booking = Booking::query()
        .with((Booking::seat, Booking::user, Booking::company))
        .find_or_fail(booking.id)
        .await?;

    assert_eq!(booking.seat.id, demo.seats[0].id);
    assert_eq!(booking.user.id, demo.member.id);
    assert_eq!(booking.company.id, demo.company.id);

    Ok(())
}

#[laravel::test]
async fn only_company_admins_can_manage_a_company(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    assert!(demo.admin.can(CompanyPolicy::manage, &demo.company).await?);
    assert!(!demo.member.can(CompanyPolicy::manage, &demo.company).await?);

    Ok(())
}

#[laravel::test]
async fn booking_owners_and_admins_can_cancel(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let outsider = User::factory().create().await?;
    let date = support::next_weekday(1);

    let member_booking = Booking::book(&demo.member, &demo.seats[0], date).await?;
    let admin_booking = Booking::book(&demo.admin, &demo.seats[1], date).await?;

    assert!(demo.member.can(BookingPolicy::cancel, &member_booking).await?);
    assert!(!demo.member.can(BookingPolicy::cancel, &admin_booking).await?);
    assert!(demo.admin.can(BookingPolicy::cancel, &member_booking).await?);
    assert!(!outsider.can(BookingPolicy::cancel, &member_booking).await?);

    Ok(())
}

#[laravel::test]
async fn membership_roles_are_per_company(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other_company = Company::factory().create().await?;

    support::join(&other_company, &demo.admin, app::models::Role::User).await?;

    assert_eq!(
        Membership::role_for(demo.admin.id, demo.company.id).await?,
        Some(app::models::Role::Admin)
    );
    assert_eq!(
        Membership::role_for(demo.admin.id, other_company.id).await?,
        Some(app::models::Role::User)
    );
    assert!(!Membership::is_admin(demo.admin.id, other_company.id).await?);

    Ok(())
}

#[laravel::test]
async fn deleting_a_company_cascades_to_its_children(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let company_id = demo.company.id;

    demo.company.delete().await?;

    assert!(
        Membership::query()
            .filter(Membership::company_id.eq(company_id))
            .count()
            .await?
            == 0
    );
    assert!(
        Location::query()
            .filter(Location::company_id.eq(company_id))
            .count()
            .await?
            == 0
    );

    Ok(())
}
