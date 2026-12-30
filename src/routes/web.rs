use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::Throttle;
use laravel::prelude::*;
use laravel::routing::resource;

use crate::http::handlers::admin;
use crate::http::handlers::admin::locations;
use crate::http::handlers::{
    auth, booking_series, bookings, bookings_finder, companies, company_memberships, current_location, favorite_seats,
    invitations, my_bookings, onboarding, profile, profile_password, room_maps, social,
};
use crate::http::middleware::ensure_company_admin::ensure_company_admin;
use crate::http::middleware::ensure_company_member::ensure_company_member;
use crate::http::middleware::ensure_password_login::ensure_password_login;
use crate::http::middleware::ensure_signup::ensure_signup;

pub fn routes(route: &mut Router) {
    route.redirect("/", "/dashboard");

    route
        .middleware(Throttle::per_minute(30).bucket("invitations"))
        .group(|route| {
            route.get("/invitations/{token}", invitations::show);
            route
                .post("/invitations/{token}", invitations::store)
                .middleware((RedirectIfAuthenticated, ensure_password_login));
            route
                .put("/invitations/{token}", invitations::update)
                .middleware(Authenticate);
        });

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.post("/login", auth::login).middleware(ensure_password_login);
        route.get("/register", auth::show_register).middleware(ensure_signup);
        route.post("/register", auth::register).middleware((
            ensure_signup,
            ensure_password_login,
            Throttle::per_minute(10).bucket("register"),
        ));
        route.get("/login/service/{provider}", social::redirect);
        route.get("/login/service/{provider}/callback", social::callback);
    });

    route.middleware(Authenticate).group(|route| {
        route.get("/onboarding", onboarding::show);
        route.post("/onboarding/company", companies::store);
        route
            .post("/onboarding/join", company_memberships::store)
            .middleware(Throttle::per_minute(10).bucket("join"));
        route.post("/logout", auth::logout);

        route.get("/profile", profile::edit);
        route
            .middleware(Throttle::per_minute(10).bucket("profile"))
            .group(|route| {
                route.patch("/profile", profile::update);
                route
                    .put("/profile/password", profile_password::update)
                    .middleware(ensure_password_login);
            });

        route.middleware(ensure_company_member).group(|route| {
            route.get("/dashboard", companies::show);
            route.put("/location", current_location::update);

            route.get("/book", bookings_finder::index);
            route.get("/rooms/{room}", room_maps::show);
            route.post("/bookings", bookings::store);
            route.delete("/bookings/{booking}", bookings::destroy);
            route.delete("/booking-series/{booking_series}", booking_series::destroy);
            route.post("/favorites/{seat}", favorite_seats::store);
            route.delete("/favorites/{seat}", favorite_seats::destroy);
            route.get("/my-bookings", my_bookings::index);

            route.prefix("/admin").middleware(ensure_company_admin).group(|route| {
                resource!(locations);

                resource!(locations::buildings);
                resource!(locations::buildings::rooms);

                route.get("/rooms/{room}/seats", admin::room_seats::edit);
                route.put("/rooms/{room}/seats", admin::room_seats::update);
                route.post("/rooms/{room}/plan", admin::room_plans::update);

                route.get("/bookings", admin::bookings::index);
                route.get("/reports", admin::reports::index);
                route.get("/reports/export", admin::reports::export);

                route.get("/members", admin::members::index);
                route.patch("/members/{membership}", admin::members::update);
                route.delete("/members/{membership}", admin::members::destroy);
                route.post("/invite-code", admin::invite_code::update);
                route
                    .middleware(Throttle::per_minute(20).bucket("company-mail"))
                    .group(|route| {
                        route.post("/invitations", admin::invitations::store);
                        route.put("/invitations/{invitation}", admin::invitations::update);
                        route.post("/email/test", admin::company_mail_tests::store);
                    });
                route.delete("/invitations/{invitation}", admin::invitations::destroy);
                route.get("/email", admin::company_mail::edit);
                route.put("/email", admin::company_mail::update);
                route.delete("/email", admin::company_mail::destroy);
                route.get("/settings", admin::settings::edit);
                route.patch("/settings", admin::settings::update);
                route.post("/logo", admin::company_logo::update);
                route.delete("/logo", admin::company_logo::destroy);
                route.get("/theme", admin::company_theme::edit);
                route.put("/theme", admin::company_theme::update);
                route.delete("/theme", admin::company_theme::destroy);
            });
        });
    });

    route.fallback(async || laravel::abort(404));
}
