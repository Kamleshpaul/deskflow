import type { BookingSlot } from '@/types/models';

/** Payload shared by the booking events broadcast on `company.{id}`. */
export type BookingEventPayload = {
    booking_id: number;
    seat_id: number;
    seat_label: string;
    room_id: number;
    room_name: string;
    user_id: number;
    user_name: string;
    date: string;
    slot: BookingSlot;
    company_id: number;
};

export type BookingCreatedPayload = BookingEventPayload;
export type BookingCancelledPayload = BookingEventPayload;

export type SeatLayoutUpdatedPayload = {
    room_id: number;
    company_id: number;
};

export type DashboardStatsUpdatedPayload = {
    company_id: number;
    date: string;
    booked: number;
    total_active_seats: number;
    occupancy: number;
};

export type CompanyChannelHandlers = {
    BookingCreated?: (event: BookingCreatedPayload) => void;
    BookingCancelled?: (event: BookingCancelledPayload) => void;
    SeatLayoutUpdated?: (event: SeatLayoutUpdatedPayload) => void;
    DashboardStatsUpdated?: (event: DashboardStatsUpdatedPayload) => void;
};

/** Every event the backend broadcasts on `company.{id}`. */
export const COMPANY_CHANNEL_EVENTS = [
    'BookingCreated',
    'BookingCancelled',
    'SeatLayoutUpdated',
    'DashboardStatsUpdated',
] as const;

export type CompanyChannelEvent = (typeof COMPANY_CHANNEL_EVENTS)[number];
