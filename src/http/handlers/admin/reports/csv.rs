//! CSV rendering for the utilization report downloads.

use super::query::Report;

/// What the export route downloads.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExportType {
    Daily,
    Rooms,
    Seats,
    People,
}

impl ExportType {
    pub fn parse(value: Option<&str>) -> laravel::Result<Self> {
        match value.unwrap_or("daily") {
            "daily" => Ok(Self::Daily),
            "rooms" => Ok(Self::Rooms),
            "seats" => Ok(Self::Seats),
            "people" => Ok(Self::People),
            _ => Err(laravel::abort(422)),
        }
    }

    pub fn slug(self) -> &'static str {
        match self {
            Self::Daily => "daily",
            Self::Rooms => "rooms",
            Self::Seats => "seats",
            Self::People => "people",
        }
    }
}

pub fn render(kind: ExportType, report: &Report) -> String {
    match kind {
        ExportType::Daily => daily(report),
        ExportType::Rooms => rooms(report),
        ExportType::Seats => seats(report),
        ExportType::People => people(report),
    }
}

fn daily(report: &Report) -> String {
    let mut csv = String::from("date,bookings,seat_days,active_seats,occupancy_percent\n");

    for day in &report.daily {
        csv.push_str(&row(&[
            &day.date.to_string(),
            &day.bookings.to_string(),
            &number(day.seat_days),
            &day.total.to_string(),
            &number(day.occupancy),
        ]));
    }

    csv
}

fn rooms(report: &Report) -> String {
    let mut csv = String::from("location,building,room,active_seats,bookings,seat_days,occupancy_percent\n");

    for room in &report.rooms {
        csv.push_str(&row(&[
            &room.location_name,
            &room.building_name,
            &room.name,
            &room.active_seats.to_string(),
            &room.bookings.to_string(),
            &number(room.seat_days),
            &number(room.occupancy),
        ]));
    }

    csv
}

fn seats(report: &Report) -> String {
    let mut csv = String::from("location,building,room,seat,active,bookings,seat_days\n");

    for seat in &report.seats {
        csv.push_str(&row(&[
            &seat.location_name,
            &seat.building_name,
            &seat.room_name,
            &seat.label,
            if seat.active { "yes" } else { "no" },
            &seat.bookings.to_string(),
            &number(seat.seat_days),
        ]));
    }

    csv
}

fn people(report: &Report) -> String {
    let mut csv = String::from("name,email,bookings,seat_days\n");

    for person in &report.people {
        csv.push_str(&row(&[
            &person.name,
            &person.email,
            &person.bookings.to_string(),
            &number(person.seat_days),
        ]));
    }

    csv
}

fn number(value: f64) -> String {
    format!("{value:.1}")
}

fn row(fields: &[&str]) -> String {
    let mut line = fields.iter().map(|field| escape(field)).collect::<Vec<_>>().join(",");
    line.push('\n');

    line
}

/// RFC 4180 quoting: fields with a comma, quote or line break are wrapped in quotes and
/// their quotes doubled. Everything else is written as-is.
pub fn escape(field: &str) -> String {
    if field.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::escape;

    #[test]
    fn csv_fields_are_quoted_only_when_needed() {
        assert_eq!(escape("Main room"), "Main room");
        assert_eq!(escape("Doe, Jane"), "\"Doe, Jane\"");
        assert_eq!(escape("Jane \"JJ\" Doe"), "\"Jane \"\"JJ\"\" Doe\"");
        assert_eq!(escape("line\nbreak"), "\"line\nbreak\"");
    }
}
