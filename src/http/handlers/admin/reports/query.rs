//! SQL aggregation behind the admin utilization report.
//!
//! Every query starts from `bookings` filtered by company, status and the report window,
//! so one tenant's rows can never reach another tenant's numbers. The database groups by
//! date, floor, seat or person (plus slot); slot weights are then applied once in Rust
//! through [`BookingSlot::weight`].

use std::collections::HashMap;

use laravel::db::{self, col};
use laravel::time::{Dates, ToSpan, civil::Date};
use serde::Serialize;

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::models::{BookingSlot, User};

/// The longest window a report may cover, inclusive.
pub const MAX_RANGE_DAYS: i64 = 366;

const BOOKED: &str = "booked";
const CANCELLED: &str = "cancelled";
const WEEKDAY_LABELS: [&str; 7] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/// The filters accepted on the reports page and on the CSV export. All fields are
/// optional, so a stale or partial query string still renders a report.
#[laravel::query]
#[derive(Serialize)]
pub struct ReportFilters {
    pub from: Option<Date>,
    pub to: Option<Date>,
    pub location_id: Option<u64>,
    pub building_id: Option<u64>,
    pub floor_id: Option<u64>,
    /// `1`/`true` counts weekdays only. Kept numeric because query strings decode
    /// `1` more reliably than `true` across clients.
    pub weekdays_only: Option<u8>,
    /// CSV export kind: `daily`, `floors`, `seats` or `people` (export route only).
    #[serde(rename = "type")]
    pub export_type: Option<String>,
}

impl ReportFilters {
    /// The window the report covers. Defaults to the last 30 days ending today.
    pub fn range(&self, today: Date) -> laravel::Result<ReportRange> {
        let end = self.to.unwrap_or(today);
        let start = self.from.unwrap_or_else(|| end.minus(29.days()));

        ReportRange::new(start, end, self.weekdays_only.unwrap_or(0) != 0)
    }
}

/// The report window, with the weekday option applied.
#[derive(Clone, Debug)]
pub struct ReportRange {
    pub start: Date,
    pub end: Date,
    pub weekdays_only: bool,
}

impl ReportRange {
    pub fn new(start: Date, end: Date, weekdays_only: bool) -> laravel::Result<Self> {
        if end < start {
            return Err(laravel::abort(422));
        }

        let days = i64::from((end - start).get_days()) + 1;

        if days > MAX_RANGE_DAYS {
            return Err(laravel::abort(422));
        }

        Ok(Self {
            start,
            end,
            weekdays_only,
        })
    }

    pub fn calendar_days(&self) -> u64 {
        (i64::from((self.end - self.start).get_days()) + 1) as u64
    }

    /// Whether a date counts in this report.
    pub fn includes(&self, date: Date) -> bool {
        !self.weekdays_only || date.is_weekday()
    }

    /// Every date that counts, in order.
    pub fn included_dates(&self) -> Vec<Date> {
        let days = i64::from((self.end - self.start).get_days());

        (0..=days)
            .map(|offset| self.start.plus(offset.days()))
            .filter(|date| self.includes(*date))
            .collect()
    }

    pub fn included_day_count(&self) -> u64 {
        self.included_dates().len() as u64
    }

    /// A long range reads better as weekly buckets.
    pub fn bucket_weeks(&self) -> bool {
        self.calendar_days() > 60
    }

    fn date_condition(&self) -> db::Condition {
        if self.weekdays_only {
            // A bounded list of dates keeps the weekend exclusion portable across drivers.
            col("bookings.date").is_in(self.included_dates())
        } else {
            col("bookings.date").between(self.start, self.end)
        }
    }
}

/// The part of a company's office a report covers, resolved from the cascade filters.
pub struct ReportScope {
    /// `None` means every floor of the company.
    pub floor_ids: Option<Vec<u64>>,
    pub active_by_floor: HashMap<u64, u64>,
    pub active_seats: u64,
}

impl ReportScope {
    pub fn resolve(office: &CompanyOffice, filters: &ReportFilters) -> laravel::Result<Self> {
        if let Some(location_id) = filters.location_id {
            laravel::abort_unless(office.location(location_id).is_some(), 404)?;
        }
        if let Some(building_id) = filters.building_id {
            laravel::abort_unless(office.building(building_id).is_some(), 404)?;
        }
        if let Some(floor_id) = filters.floor_id {
            laravel::abort_unless(office.floor(floor_id).is_some(), 404)?;
        }

        // A combination that can't exist (a floor outside the chosen building) is a
        // stale or hand-edited URL, not a different company's record: 404 keeps it opaque.
        if let (Some(location_id), Some(building_id)) = (filters.location_id, filters.building_id) {
            let matches = office
                .building(building_id)
                .is_some_and(|building| building.location_id == location_id);
            laravel::abort_unless(matches, 404)?;
        }
        if let (Some(building_id), Some(floor_id)) = (filters.building_id, filters.floor_id) {
            let matches = office
                .floor(floor_id)
                .is_some_and(|floor| floor.building_id == building_id);
            laravel::abort_unless(matches, 404)?;
        }
        if let (Some(location_id), Some(floor_id)) = (filters.location_id, filters.floor_id) {
            let matches = office
                .location_of_floor(floor_id)
                .is_some_and(|location| location.id == location_id);
            laravel::abort_unless(matches, 404)?;
        }

        let floor_ids = if let Some(floor_id) = filters.floor_id {
            Some(vec![floor_id])
        } else if let Some(building_id) = filters.building_id {
            Some(
                office
                    .floors
                    .iter()
                    .filter(|floor| floor.building_id == building_id)
                    .map(|floor| floor.id)
                    .collect(),
            )
        } else {
            filters
                .location_id
                .map(|location_id| office.floor_ids_in_location(location_id))
        };
        let mut active_by_floor = HashMap::new();

        for seat in office.seats.iter().filter(|seat| seat.is_active) {
            if floor_ids.as_ref().is_none_or(|ids| ids.contains(&seat.floor_id)) {
                *active_by_floor.entry(seat.floor_id).or_insert(0u64) += 1;
            }
        }

        let active_seats = active_by_floor.values().sum();

        Ok(Self {
            floor_ids,
            active_by_floor,
            active_seats,
        })
    }

    pub fn includes_floor(&self, floor_id: u64) -> bool {
        self.floor_ids.as_ref().is_none_or(|ids| ids.contains(&floor_id))
    }
}

/// One day of the occupancy chart.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPoint {
    pub date: Date,
    pub bookings: u64,
    pub seat_days: f64,
    pub total: u64,
    pub occupancy: f64,
}

/// Average occupancy for one weekday across the window.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekdayPoint {
    pub weekday: u8,
    pub label: &'static str,
    pub days: u64,
    pub seat_days: f64,
    pub capacity: u64,
    pub occupancy: f64,
}

/// One floor's line in the breakdown table.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FloorReport {
    pub id: u64,
    pub name: String,
    pub building_name: String,
    pub location_name: String,
    pub active_seats: u64,
    pub bookings: u64,
    pub seat_days: f64,
    pub occupancy: f64,
}

/// One seat's usage, including active seats nobody booked.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeatUsage {
    pub id: u64,
    pub label: String,
    pub floor_name: String,
    pub building_name: String,
    pub location_name: String,
    pub active: bool,
    pub bookings: u64,
    pub seat_days: f64,
}

/// One person's usage in the window.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PersonUsage {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub bookings: u64,
    pub seat_days: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeakDay {
    pub date: Date,
    pub occupancy: f64,
}

/// The summary tiles above the charts.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub average_occupancy: f64,
    pub peak: Option<PeakDay>,
    pub seat_days: f64,
    pub bookings: u64,
    pub unique_people: u64,
    pub cancellations: u64,
    pub cancellation_rate: f64,
    pub average_bookings_per_person: f64,
    pub active_seats: u64,
    pub included_days: u64,
}

/// Everything the page and the CSV exports read.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub summary: Summary,
    pub daily: Vec<DailyPoint>,
    pub weekday_pattern: Vec<WeekdayPoint>,
    pub floors: Vec<FloorReport>,
    /// Every seat in scope, busiest first.
    pub seats: Vec<SeatUsage>,
    pub people: Vec<PersonUsage>,
}

impl Report {
    pub async fn build(
        company_id: u64,
        range: &ReportRange,
        scope: &ReportScope,
        office: &CompanyOffice,
        people_limit: Option<u64>,
    ) -> laravel::Result<Report> {
        // Each section is its own query, so they all run at once.
        let (daily, unique_people, cancellations, floors, seats, people) = tokio::try_join!(
            daily(company_id, range, scope),
            unique_people(company_id, range, scope),
            cancellations(company_id, range, scope),
            floors(company_id, range, scope, office),
            seats(company_id, range, scope, office),
            people(company_id, range, scope, people_limit),
        )?;

        let bookings: u64 = daily.iter().map(|day| day.bookings).sum();
        let seat_days: f64 = daily.iter().map(|day| day.seat_days).sum();
        let included_days = range.included_day_count();
        let capacity = (scope.active_seats as f64) * (included_days as f64);

        let mut peak: Option<&DailyPoint> = None;
        for day in &daily {
            if peak.is_none_or(|best| day.occupancy > best.occupancy) {
                peak = Some(day);
            }
        }

        let summary = Summary {
            average_occupancy: company_scope::percent(seat_days, capacity),
            peak: peak.map(|day| PeakDay {
                date: day.date,
                occupancy: day.occupancy,
            }),
            seat_days: round1(seat_days),
            bookings,
            unique_people,
            cancellations,
            cancellation_rate: company_scope::percent(cancellations as f64, (bookings + cancellations) as f64),
            average_bookings_per_person: if unique_people == 0 {
                0.0
            } else {
                round1(bookings as f64 / unique_people as f64)
            },
            active_seats: scope.active_seats,
            included_days,
        };

        Ok(Report {
            summary,
            weekday_pattern: weekday_pattern(&daily, range, scope),
            floors,
            seats,
            people,
            daily,
        })
    }

    /// Busiest seats first, skipping seats nobody booked.
    pub fn top_seats(&self, limit: usize) -> Vec<&SeatUsage> {
        self.seats
            .iter()
            .filter(|seat| seat.seat_days > 0.0)
            .take(limit)
            .collect()
    }

    /// Quietest active seats first, zero-use seats included.
    pub fn least_used_seats(&self, limit: usize) -> Vec<&SeatUsage> {
        let mut seats: Vec<&SeatUsage> = self.seats.iter().filter(|seat| seat.active).collect();
        seats.sort_by(|a, b| {
            a.seat_days
                .total_cmp(&b.seat_days)
                .then_with(|| a.bookings.cmp(&b.bookings))
                .then_with(|| a.label.cmp(&b.label))
        });
        seats.truncate(limit);
        seats
    }
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

/// Starts every report query: this company's rows in the window with one status.
fn base(company_id: u64, range: &ReportRange, status: &str) -> db::Builder {
    db::table("bookings")
        .filter(col("bookings.company_id").eq(company_id) & col("bookings.status").eq(status) & range.date_condition())
}

/// Narrows a query to the chosen floors. Joining `seats` keeps this to one statement.
fn floor_filter(query: db::Builder, floor_ids: Option<&[u64]>) -> db::Builder {
    match floor_ids {
        Some(ids) => query
            .join("seats", col("seats.id").eq(col("bookings.seat_id")))
            .filter(col("seats.floor_id").is_in(ids)),
        None => query,
    }
}

#[derive(db::FromRow)]
struct DailyRow {
    date: Date,
    slot: BookingSlot,
    bookings: u64,
}

/// Bookings per date and slot, grouped by the database.
async fn daily_rows(company_id: u64, range: &ReportRange, scope: &ReportScope) -> laravel::Result<Vec<DailyRow>> {
    floor_filter(base(company_id, range, BOOKED), scope.floor_ids.as_deref())
        .select(("bookings.date", "bookings.slot", col("*").count().alias("bookings")))
        .group_by(["bookings.date", "bookings.slot"])
        .get()
        .await
}

async fn daily(company_id: u64, range: &ReportRange, scope: &ReportScope) -> laravel::Result<Vec<DailyPoint>> {
    let mut totals: HashMap<String, (u64, f64)> = HashMap::new();

    for row in daily_rows(company_id, range, scope).await? {
        let entry = totals.entry(row.date.to_string()).or_insert((0, 0.0));
        entry.0 += row.bookings;
        entry.1 += row.slot.weight() * row.bookings as f64;
    }

    Ok(range
        .included_dates()
        .into_iter()
        .map(|date| {
            let (bookings, seat_days) = totals.get(&date.to_string()).copied().unwrap_or((0, 0.0));

            DailyPoint {
                date,
                bookings,
                seat_days: round1(seat_days),
                total: scope.active_seats,
                occupancy: company_scope::percent(seat_days, scope.active_seats as f64),
            }
        })
        .collect())
}

fn weekday_pattern(daily: &[DailyPoint], range: &ReportRange, scope: &ReportScope) -> Vec<WeekdayPoint> {
    let by_date: HashMap<String, &DailyPoint> = daily.iter().map(|day| (day.date.to_string(), day)).collect();
    let mut days = [0u64; 7];
    let mut seat_days = [0.0f64; 7];

    for date in range.included_dates() {
        let index = (date.weekday() as i64 - 1) as usize;
        days[index] += 1;

        if let Some(day) = by_date.get(&date.to_string()) {
            seat_days[index] += day.seat_days;
        }
    }

    (0..7)
        .map(|index| {
            let capacity = scope.active_seats * days[index];

            WeekdayPoint {
                weekday: index as u8,
                label: WEEKDAY_LABELS[index],
                days: days[index],
                seat_days: round1(seat_days[index]),
                capacity,
                occupancy: company_scope::percent(seat_days[index], capacity as f64),
            }
        })
        .collect()
}

#[derive(db::FromRow)]
struct FloorRow {
    floor_id: u64,
    slot: BookingSlot,
    bookings: u64,
}

async fn floors(
    company_id: u64,
    range: &ReportRange,
    scope: &ReportScope,
    office: &CompanyOffice,
) -> laravel::Result<Vec<FloorReport>> {
    let mut query = base(company_id, range, BOOKED).join("seats", col("seats.id").eq(col("bookings.seat_id")));

    if let Some(ids) = scope.floor_ids.as_deref() {
        query = query.filter(col("seats.floor_id").is_in(ids));
    }

    let rows: Vec<FloorRow> = query
        .select(("seats.floor_id", "bookings.slot", col("*").count().alias("bookings")))
        .group_by(["seats.floor_id", "bookings.slot"])
        .get()
        .await?;

    let mut totals: HashMap<u64, (u64, f64)> = HashMap::new();
    for row in rows {
        let entry = totals.entry(row.floor_id).or_insert((0, 0.0));
        entry.0 += row.bookings;
        entry.1 += row.slot.weight() * row.bookings as f64;
    }

    let included_days = range.included_day_count() as f64;

    Ok(office
        .floors
        .iter()
        .filter(|floor| scope.includes_floor(floor.id))
        .map(|floor| {
            let (bookings, seat_days) = totals.get(&floor.id).copied().unwrap_or((0, 0.0));
            let active_seats = scope.active_by_floor.get(&floor.id).copied().unwrap_or(0);

            FloorReport {
                id: floor.id,
                name: floor.name.clone(),
                building_name: office
                    .building(floor.building_id)
                    .map(|building| building.name.clone())
                    .unwrap_or_default(),
                location_name: office
                    .location_of_floor(floor.id)
                    .map(|location| location.name.clone())
                    .unwrap_or_default(),
                active_seats,
                bookings,
                seat_days: round1(seat_days),
                occupancy: company_scope::percent(seat_days, active_seats as f64 * included_days),
            }
        })
        .collect())
}

#[derive(db::FromRow)]
struct SeatRow {
    id: u64,
    slot: BookingSlot,
    bookings: u64,
}

async fn seats(
    company_id: u64,
    range: &ReportRange,
    scope: &ReportScope,
    office: &CompanyOffice,
) -> laravel::Result<Vec<SeatUsage>> {
    let mut query = base(company_id, range, BOOKED).join("seats", col("seats.id").eq(col("bookings.seat_id")));

    if let Some(ids) = scope.floor_ids.as_deref() {
        query = query.filter(col("seats.floor_id").is_in(ids));
    }

    let rows: Vec<SeatRow> = query
        .select(("seats.id", "bookings.slot", col("*").count().alias("bookings")))
        .group_by(["seats.id", "bookings.slot"])
        .get()
        .await?;

    let mut totals: HashMap<u64, (u64, f64)> = HashMap::new();
    for row in rows {
        let entry = totals.entry(row.id).or_insert((0, 0.0));
        entry.0 += row.bookings;
        entry.1 += row.slot.weight() * row.bookings as f64;
    }

    let mut seats: Vec<SeatUsage> = office
        .seats
        .iter()
        .filter(|seat| scope.includes_floor(seat.floor_id))
        .map(|seat| {
            let (bookings, seat_days) = totals.get(&seat.id).copied().unwrap_or((0, 0.0));
            let floor = office.floor(seat.floor_id);

            SeatUsage {
                id: seat.id,
                label: seat.label.clone(),
                floor_name: floor.map(|floor| floor.name.clone()).unwrap_or_default(),
                building_name: floor
                    .and_then(|floor| office.building(floor.building_id))
                    .map(|building| building.name.clone())
                    .unwrap_or_default(),
                location_name: office
                    .location_of_floor(seat.floor_id)
                    .map(|location| location.name.clone())
                    .unwrap_or_default(),
                active: seat.is_active,
                bookings,
                seat_days: round1(seat_days),
            }
        })
        .collect();

    seats.sort_by(|a, b| {
        b.seat_days
            .total_cmp(&a.seat_days)
            .then_with(|| b.bookings.cmp(&a.bookings))
            .then_with(|| a.label.cmp(&b.label))
    });

    Ok(seats)
}

#[derive(db::FromRow)]
struct PersonRow {
    user_id: u64,
    slot: BookingSlot,
    bookings: u64,
}

async fn people(
    company_id: u64,
    range: &ReportRange,
    scope: &ReportScope,
    limit: Option<u64>,
) -> laravel::Result<Vec<PersonUsage>> {
    let rows: Vec<PersonRow> = floor_filter(base(company_id, range, BOOKED), scope.floor_ids.as_deref())
        .select(("bookings.user_id", "bookings.slot", col("*").count().alias("bookings")))
        .group_by(["bookings.user_id", "bookings.slot"])
        .get()
        .await?;

    let mut totals: HashMap<u64, (u64, f64)> = HashMap::new();
    for row in rows {
        let entry = totals.entry(row.user_id).or_insert((0, 0.0));
        entry.0 += row.bookings;
        entry.1 += row.slot.weight() * row.bookings as f64;
    }

    let mut ranked: Vec<(u64, u64, f64)> = totals
        .into_iter()
        .map(|(user_id, (bookings, seat_days))| (user_id, bookings, seat_days))
        .collect();

    ranked.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then_with(|| b.2.total_cmp(&a.2))
            .then_with(|| a.0.cmp(&b.0))
    });

    if let Some(limit) = limit {
        ranked.truncate(limit as usize);
    }

    let ids: Vec<u64> = ranked.iter().map(|(id, _, _)| *id).collect();
    let users: HashMap<u64, User> = User::query()
        .filter(User::id.is_in(&ids))
        .get()
        .await?
        .into_iter()
        .map(|user| (user.id, user))
        .collect();

    Ok(ranked
        .into_iter()
        .filter_map(|(id, bookings, seat_days)| {
            let user = users.get(&id)?;

            Some(PersonUsage {
                id,
                name: user.name.clone(),
                email: user.email.clone(),
                bookings,
                seat_days: round1(seat_days),
            })
        })
        .collect())
}

async fn unique_people(company_id: u64, range: &ReportRange, scope: &ReportScope) -> laravel::Result<u64> {
    floor_filter(base(company_id, range, BOOKED), scope.floor_ids.as_deref())
        .select([col("bookings.user_id").count_distinct().alias("people")])
        .value::<u64>("people")
        .await
        .map(|people| people.unwrap_or(0))
}

async fn cancellations(company_id: u64, range: &ReportRange, scope: &ReportScope) -> laravel::Result<u64> {
    floor_filter(base(company_id, range, CANCELLED), scope.floor_ids.as_deref())
        .count()
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_full_day_is_one_seat_day_and_a_half_day_is_half() {
        assert_eq!(BookingSlot::FullDay.weight(), 1.0);
        assert_eq!(BookingSlot::Morning.weight(), 0.5);
        assert_eq!(BookingSlot::Afternoon.weight(), 0.5);
    }

    #[test]
    fn a_weekdays_only_range_skips_saturday_and_sunday() {
        let range = ReportRange::new("2026-12-07".parse().unwrap(), "2026-12-13".parse().unwrap(), true).unwrap();

        assert_eq!(range.calendar_days(), 7);
        assert_eq!(range.included_day_count(), 5);
    }
}
