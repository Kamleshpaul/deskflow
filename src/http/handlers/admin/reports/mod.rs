//! Admin utilization reports: the filtered page and its CSV exports.

pub mod csv;
pub mod query;

use laravel::http::Download;
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde_json::json;

use self::csv::ExportType;
use self::query::{Report, ReportFilters, ReportScope};
use crate::http::handlers::company_scope::CompanyOffice;
use crate::http::middleware::CurrentCompany;

/// The report page. Every filter lives in the query string so a report is shareable.
pub async fn index(current: CurrentCompany, Query(filters): Query<ReportFilters>) -> laravel::Result<Page> {
    let today = current.today();
    let range = filters.range(today)?;
    let office = CompanyOffice::load(current.company.id).await?;
    let scope = ReportScope::resolve(&office, &filters)?;
    let report = Report::build(current.company.id, &range, &scope, &office, Some(20)).await?;

    let locations: Vec<_> = office
        .locations
        .iter()
        .map(|location| json!({ "id": location.id, "name": location.name }))
        .collect();

    let buildings: Vec<_> = office
        .buildings
        .iter()
        .map(|building| {
            json!({
                "id": building.id,
                "name": building.name,
                "locationId": building.location_id,
            })
        })
        .collect();

    let floors: Vec<_> = office
        .floors
        .iter()
        .map(|floor| {
            json!({
                "id": floor.id,
                "name": floor.name,
                "buildingId": floor.building_id,
                "locationId": office.building(floor.building_id).map(|building| building.location_id),
            })
        })
        .collect();

    Ok(inertia::render(
        "Admin/Reports",
        props! {
            today,
            filters => json!({
                "from": range.start,
                "to": range.end,
                "locationId": filters.location_id,
                "buildingId": filters.building_id,
                "floorId": filters.floor_id,
                "weekdaysOnly": range.weekdays_only,
            }),
            options => json!({
                "locations": locations,
                "buildings": buildings,
                "floors": floors,
            }),
            report => json!({
                "summary": &report.summary,
                "daily": &report.daily,
                "bucket": if range.bucket_weeks() { "week" } else { "day" },
                "weekdayPattern": &report.weekday_pattern,
                "floors": &report.floors,
                "topSeats": report.top_seats(10),
                "leastSeats": report.least_used_seats(10),
                "people": &report.people,
            }),
        },
    ))
}

/// The same report as a CSV download: `type=daily|floors|seats|people`.
pub async fn export(current: CurrentCompany, Query(filters): Query<ReportFilters>) -> laravel::Result<Download> {
    let range = filters.range(current.today())?;
    let kind = ExportType::parse(filters.export_type.as_deref())?;
    let office = CompanyOffice::load(current.company.id).await?;
    let scope = ReportScope::resolve(&office, &filters)?;
    let report = Report::build(current.company.id, &range, &scope, &office, None).await?;

    Ok(Download::new(
        format!("deskflow-{}-{}-{}.csv", kind.slug(), range.start, range.end),
        csv::render(kind, &report),
    ))
}
