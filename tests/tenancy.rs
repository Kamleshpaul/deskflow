use app::models::{
    Booking, BookingSeries, BookingSlot, BookingStatus, Company, CompanySettings, FavoriteSeat, Location, Membership,
    Role, Seat, User, weekdays,
};
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::{Dates, ToSpan};

mod support;

#[laravel::test]
async fn guests_are_redirected_from_company_pages(app: Application) -> laravel::Result<()> {
    support::demo().await?;

    app.get("/dashboard").await.assert_redirect_to("/login");
    app.get("/book").await.assert_redirect_to("/login");

    Ok(())
}

#[laravel::test]
async fn users_without_a_company_are_sent_to_onboarding(app: Application) -> laravel::Result<()> {
    support::demo().await?;
    let outsider = User::factory().create().await?;

    for path in [
        "/dashboard",
        "/book",
        "/my-bookings",
        "/admin/members",
        "/admin/settings",
    ] {
        app.get(path)
            .acting_as(&outsider)
            .await
            .assert_redirect_to("/onboarding");
    }

    Ok(())
}

#[laravel::test]
async fn members_see_the_company_dashboard(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard")
        .equals("currentCompany.slug", "acme")
        .equals("currentCompany.role", "user")
        .missing("companies")
        .missing("auth.user.password")
        .missing("auth.user.remember_token");

    app.get("/")
        .acting_as(&demo.member)
        .await
        .assert_redirect_to("/dashboard");

    Ok(())
}

#[laravel::test]
async fn members_cannot_open_admin_pages(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/members")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    app.get("/admin/settings")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    app.get("/admin/bookings")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn admins_can_view_members_and_settings(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/members")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Members")
        .has("inviteCode")
        .has_count("members", 2);

    app.get("/admin/settings")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Settings")
        .equals("company.name", "Acme")
        .equals("settings.maxDaysAhead", json!(30));

    Ok(())
}

#[laravel::test]
async fn admins_can_update_company_settings(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.patch("/admin/settings")
        .acting_as(&demo.admin)
        .form([
            ("name", "Acme Berlin"),
            ("timezone", "Europe/Berlin"),
            ("max_days_ahead", "14"),
            ("allow_past", "1"),
            ("monday", "1"),
            ("wednesday", "1"),
        ])
        .await
        .assert_redirect();

    let company = Company::find_or_fail(demo.company.id).await?;
    assert_eq!(company.name, "Acme Berlin");
    assert_eq!(company.timezone, "Europe/Berlin");

    let settings = CompanySettings::for_company(demo.company.id)
        .await?
        .expect("settings exist");
    assert_eq!(settings.max_days_ahead, 14);
    assert_eq!(settings.allowed_weekdays, weekdays::MONDAY | weekdays::WEDNESDAY);
    assert!(settings.allow_past);

    Ok(())
}

#[laravel::test]
async fn the_default_utc_timezone_is_valid(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.patch("/admin/settings")
        .acting_as(&demo.admin)
        .form([
            ("name", "Acme"),
            ("timezone", "UTC"),
            ("max_days_ahead", "30"),
            ("monday", "1"),
            ("tuesday", "1"),
            ("wednesday", "1"),
            ("thursday", "1"),
            ("friday", "1"),
        ])
        .await
        .assert_redirect()
        .assert_valid(&["timezone"]);

    Ok(())
}

#[laravel::test]
async fn admins_can_change_member_roles_and_remove_members(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let member_membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("member membership");

    app.patch(format!("/admin/members/{}", member_membership.id))
        .acting_as(&demo.admin)
        .form([("role", "admin")])
        .await
        .assert_redirect();

    assert_eq!(
        Membership::role_for(demo.member.id, demo.company.id).await?,
        Some(Role::Admin)
    );

    app.delete(format!("/admin/members/{}", member_membership.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    assert!(Membership::find_for(demo.member.id, demo.company.id).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn the_last_admin_cannot_demote_or_remove_themselves(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let admin_membership = Membership::find_for(demo.admin.id, demo.company.id)
        .await?
        .expect("admin membership");

    app.patch(format!("/admin/members/{}", admin_membership.id))
        .acting_as(&demo.admin)
        .form([("role", "user")])
        .from("/admin/members")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    assert_eq!(
        Membership::role_for(demo.admin.id, demo.company.id).await?,
        Some(Role::Admin)
    );

    app.delete(format!("/admin/members/{}", admin_membership.id))
        .acting_as(&demo.admin)
        .from("/admin/members")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    assert!(Membership::find_for(demo.admin.id, demo.company.id).await?.is_some());

    Ok(())
}

#[laravel::test]
async fn an_admin_who_steps_down_lands_on_the_dashboard(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let member_membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("member membership");
    let admin_membership = Membership::find_for(demo.admin.id, demo.company.id)
        .await?
        .expect("admin membership");

    // With a second admin in place, the first may step down, and is sent out of the admin area.
    app.patch(format!("/admin/members/{}", member_membership.id))
        .acting_as(&demo.admin)
        .form([("role", "admin")])
        .await
        .assert_redirect();

    app.patch(format!("/admin/members/{}", admin_membership.id))
        .acting_as(&demo.admin)
        .form([("role", "user")])
        .from("/admin/members")
        .await
        .assert_redirect_to("/dashboard");

    assert_eq!(
        Membership::role_for(demo.admin.id, demo.company.id).await?,
        Some(Role::User)
    );

    Ok(())
}

#[laravel::test]
async fn creating_a_company_makes_the_creator_an_admin(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/onboarding/company")
        .acting_as(&user)
        .form([("name", "Initech")])
        .await
        .assert_redirect_to("/dashboard");

    let company = Company::first_where(Company::slug.eq("initech"))
        .await?
        .expect("company created");

    assert_eq!(Membership::role_for(user.id, company.id).await?, Some(Role::Admin));
    assert!(CompanySettings::for_company(company.id).await?.is_some());
    assert_eq!(company.invite_code.len(), 8);

    Ok(())
}

#[laravel::test]
async fn users_can_join_a_company_with_an_invite_code(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let user = User::factory().create().await?;

    app.post("/onboarding/join")
        .acting_as(&user)
        .form([("invite_code", "acme-demo")])
        .await
        .assert_redirect_to("/dashboard");

    assert_eq!(Membership::role_for(user.id, demo.company.id).await?, Some(Role::User));

    Ok(())
}

#[laravel::test]
async fn joining_rejects_invalid_codes_and_existing_members(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.post("/onboarding/join")
        .acting_as(&demo.member)
        .form([("invite_code", "ACME-DEMO")])
        .await
        .assert_redirect()
        .assert_invalid(&["invite_code"]);

    let outsider = User::factory().create().await?;

    app.post("/onboarding/join")
        .acting_as(&outsider)
        .form([("invite_code", "NOPE-NOPE")])
        .await
        .assert_redirect()
        .assert_invalid(&["invite_code"]);

    Ok(())
}

#[laravel::test]
async fn a_second_company_is_rejected(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.post("/onboarding/company")
        .acting_as(&demo.member)
        .form([("name", "Initech")])
        .await
        .assert_redirect()
        .assert_invalid(&["name"]);

    app.post("/onboarding/join")
        .acting_as(&demo.member)
        .form([("invite_code", "ACME-DEMO")])
        .await
        .assert_redirect()
        .assert_invalid(&["invite_code"]);

    assert_eq!(
        Membership::query()
            .filter(Membership::user_id.eq(demo.member.id))
            .count()
            .await?,
        1
    );

    Ok(())
}

#[laravel::test]
async fn a_user_cannot_have_two_memberships(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other_company = Company::factory().create().await?;

    let result = create!(Membership {
        company: &other_company,
        user: &demo.member,
        role: Role::User,
    })
    .await;

    assert!(result.is_err());

    Ok(())
}

#[laravel::test]
async fn onboarding_redirects_users_who_already_have_a_company(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/onboarding")
        .acting_as(&demo.member)
        .await
        .assert_redirect_to("/dashboard");

    Ok(())
}

#[laravel::test]
async fn the_dashboard_shows_the_company_page_or_sends_users_to_onboarding(app: Application) -> laravel::Result<()> {
    let loner = User::factory().create().await?;

    app.get("/dashboard")
        .acting_as(&loner)
        .await
        .assert_redirect_to("/onboarding");

    let demo = support::demo().await?;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard");

    Ok(())
}

#[laravel::test]
async fn another_companys_records_are_not_found(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let globex = Company::factory().create().await?;
    let globex_admin = User::factory().create().await?;
    support::join(&globex, &globex_admin, Role::Admin).await?;

    let location = Location::first_where(Location::company_id.eq(demo.company.id))
        .await?
        .expect("demo location");
    let booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;

    app.get(format!("/rooms/{}", demo.room.id))
        .acting_as(&globex_admin)
        .await
        .assert_not_found();

    app.get(format!("/admin/locations/{}/edit", location.id))
        .acting_as(&globex_admin)
        .await
        .assert_not_found();

    app.delete(format!("/bookings/{}", booking.id))
        .acting_as(&globex_admin)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn admins_can_regenerate_the_invite_code(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.post("/admin/invite-code")
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    let company = Company::find_or_fail(demo.company.id).await?;

    assert_ne!(company.invite_code, "ACME-DEMO");
    assert_eq!(company.invite_code.len(), 8);

    Ok(())
}

#[laravel::test]
async fn joining_is_rate_limited(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    for _ in 0..10 {
        app.post("/onboarding/join")
            .acting_as(&user)
            .form([("invite_code", "NOPE-NOPE")])
            .await
            .assert_redirect();
    }

    app.post("/onboarding/join")
        .acting_as(&user)
        .form([("invite_code", "NOPE-NOPE")])
        .await
        .assert_status(429);

    Ok(())
}

#[laravel::test]
async fn members_cannot_change_their_own_role(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("member membership");

    app.patch(format!("/admin/members/{}", membership.id))
        .acting_as(&demo.member)
        .form([("role", "admin")])
        .await
        .assert_forbidden();

    assert_eq!(
        Membership::role_for(demo.member.id, demo.company.id).await?,
        Some(Role::User)
    );

    Ok(())
}

#[laravel::test]
async fn another_companys_membership_is_not_found(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let globex = Company::factory().create().await?;
    let other_admin = User::factory().create().await?;
    let membership = support::join(&globex, &other_admin, Role::Admin).await?;

    app.patch(format!("/admin/members/{}", membership.id))
        .acting_as(&demo.admin)
        .form([("role", "user")])
        .await
        .assert_not_found();

    app.delete(format!("/admin/members/{}", membership.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn removing_a_member_frees_their_upcoming_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let day = support::next_weekday(1);
    let past = create!(Booking {
        seat: &demo.seats[0],
        user: &demo.member,
        company: &demo.company,
        date: day.minus(30.days()),
    })
    .await?;
    let single = Booking::book(&demo.member, &demo.seats[0], day).await?;
    let outcome = BookingSeries::create_weekly(
        demo.company.id,
        &demo.member,
        &demo.seats[1],
        day.plus(7.days()),
        day.plus(14.days()),
        BookingSlot::FullDay,
        weekdays::bit(day.weekday()),
    )
    .await?;
    let series = outcome.series.expect("a series");
    let colleague = Booking::book(&demo.admin, &demo.seats[2], day).await?;
    let membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("a membership");

    app.delete(format!("/admin/members/{}", membership.id))
        .acting_as(&demo.admin)
        .from("/admin/members")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .flash("success", "Member removed and their 3 upcoming bookings cancelled.");

    let status = async |id| Booking::find_or_fail(id).await.map(|booking| booking.status);
    assert_eq!(status(single.id).await?, BookingStatus::Cancelled);
    assert_eq!(status(past.id).await?, BookingStatus::Booked, "history stays");
    assert_eq!(status(colleague.id).await?, BookingStatus::Booked);
    assert!(BookingSeries::find_or_fail(series.id).await?.cancelled_at.is_some());
    Booking::book(&demo.admin, &demo.seats[1], day.plus(7.days())).await?;

    Ok(())
}

#[laravel::test]
async fn a_day_booked_at_an_old_company_does_not_block_the_new_one(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let day = support::next_weekday(1);
    let old = Company::factory().create().await?;
    let old_seat = Seat::factory().create().await?;
    create!(Booking {
        seat: &old_seat,
        user: &demo.member,
        company: &old,
        date: day,
    })
    .await?;

    Booking::book(&demo.member, &demo.seats[0], day).await?;

    Ok(())
}

#[laravel::test]
async fn leaving_a_company_clears_your_starred_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[0],
    })
    .await?;
    let membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("member membership");

    app.delete(format!("/admin/members/{}", membership.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    assert_eq!(FavoriteSeat::count_for_user(demo.member.id).await?, 0);

    Ok(())
}

#[laravel::test]
async fn two_admins_removing_each_other_leave_one_behind(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other = User::factory().create().await?;
    let second = support::join(&demo.company, &other, Role::Admin).await?;
    let first = Membership::find_for(demo.admin.id, demo.company.id)
        .await?
        .expect("admin membership");

    // Both requests got past the admin check before either changed anything.
    assert!(second.remove().await?.is_some());
    assert!(first.remove().await?.is_none());

    app.get("/admin/members").acting_as(&demo.admin).await.assert_ok();

    Ok(())
}
