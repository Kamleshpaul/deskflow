mod bookings;

use laravel::event::Event;

pub use bookings::*;

#[derive(Event)]
pub struct ExampleEvent {
    pub id: u64,
}
