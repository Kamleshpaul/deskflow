use laravel::event::Event;
use laravel::time::civil::Date;

use crate::models::BookingSlot;

/// A booking was created. Broadcast to everyone in the company so dashboards and floor maps update.
#[derive(Event)]
#[event(broadcast(private = "company.{company_id}"))]
pub struct BookingCreated {
    pub booking_id: u64,
    pub seat_id: u64,
    pub seat_label: String,
    pub floor_id: u64,
    pub floor_name: String,
    pub user_name: String,
    pub date: Date,
    pub slot: BookingSlot,
    pub company_id: u64,
}

/// A booking was cancelled.
#[derive(Event)]
#[event(broadcast(private = "company.{company_id}"))]
pub struct BookingCancelled {
    pub booking_id: u64,
    pub seat_id: u64,
    pub seat_label: String,
    pub floor_id: u64,
    pub floor_name: String,
    pub user_name: String,
    pub date: Date,
    pub slot: BookingSlot,
    pub company_id: u64,
}

/// Seats were added, moved, or removed on a floor.
#[derive(Event)]
#[event(broadcast(private = "company.{company_id}"))]
pub struct SeatLayoutUpdated {
    pub floor_id: u64,
    pub company_id: u64,
}

/// The dashboard's occupancy numbers for one company and day were recomputed.
#[derive(Event)]
#[event(broadcast(private = "company.{company_id}"))]
pub struct DashboardStatsUpdated {
    pub company_id: u64,
    pub date: Date,
    /// Seat-days booked: a half-day booking counts as 0.5.
    pub booked: f64,
    pub total_active_seats: u64,
    pub occupancy: f64,
}
