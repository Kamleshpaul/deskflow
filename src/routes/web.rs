use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::{PreventRequestForgery, Throttle};
use laravel::prelude::*;
use laravel::routing::resource;

use crate::http::handlers::admin;
use crate::http::handlers::admin::locations;
use crate::http::handlers::{
    auth, booking_series, bookings, bookings_finder, companies, company_memberships, current_location, favorite_seats,
    floor_maps, my_bookings, onboarding,
};
use crate::http::middleware::ensure_company_admin::ensure_company_admin;
use crate::http::middleware::ensure_company_member::ensure_company_member;

pub fn routes(route: &mut Router) {
    route.redirect("/", "/dashboard");

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.post("/login", auth::login);
        route.get("/register", auth::show_register);
        route
            .post("/register", auth::register)
            .middleware(Throttle::per_minute(10).bucket("register"));
    });

    route.middleware(Authenticate).group(|route| {
        route.get("/onboarding", onboarding::show);
        route.post("/onboarding/company", companies::store);
        route
            .post("/onboarding/join", company_memberships::store)
            .middleware(Throttle::per_minute(10).bucket("join"));
        route.post("/logout", auth::logout);

        route.middleware(ensure_company_member).group(|route| {
            route.get("/dashboard", companies::show);
            route.put("/location", current_location::update);

            route.get("/book", bookings_finder::index);
            route.get("/floors/{floor}", floor_maps::show);
            route.post("/bookings", bookings::store);
            route.delete("/bookings/{booking}", bookings::destroy);
            route.delete("/booking-series/{booking_series}", booking_series::destroy);
            route.post("/favorites/{seat}", favorite_seats::store);
            route.delete("/favorites/{seat}", favorite_seats::destroy);
            route.get("/my-bookings", my_bookings::index);

            route.prefix("/admin").middleware(ensure_company_admin).group(|route| {
                resource!(locations);

                resource!(locations::buildings);
                resource!(locations::buildings::floors);

                route.get("/floors/{floor}/seats", admin::floor_seats::edit);
                route.put("/floors/{floor}/seats", admin::floor_seats::update);
                route.post("/floors/{floor}/plan", admin::floor_plans::update);

                route.get("/bookings", admin::bookings::index);
                route.get("/reports", admin::reports::index);
                route.get("/reports/export", admin::reports::export);

                route.get("/members", admin::members::index);
                route.patch("/members/{membership}", admin::members::update);
                route.delete("/members/{membership}", admin::members::destroy);
                route.post("/invite-code", admin::invite_code::update);
                route.get("/settings", admin::settings::edit);
                route.patch("/settings", admin::settings::update);
            });
        });
    });

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
