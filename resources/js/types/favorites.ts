import type { BookingSlot } from '@/types/models';

export type FavoriteSeatStatus = 'free' | 'partly' | 'taken' | 'yours' | 'inactive';

export type FavoriteSlotState = 'free' | 'taken' | 'yours';

/** Who holds each half of the day, only sent when the company uses half-day slots. */
export interface FavoriteSlotStates {
    morning: FavoriteSlotState;
    afternoon: FavoriteSlotState;
}

/** A starred seat with its availability on one day, as sent by the backend. */
export interface FavoriteSeatSummary {
    id: number;
    seatId: number;
    seatLabel: string;
    floorId: number;
    floorName: string;
    buildingName: string;
    locationName: string;
    status: FavoriteSeatStatus;
    bookingId: number | null;
    isActive: boolean;
    slots: FavoriteSlotStates | null;
    /** Slots this viewer can still book on the seat, following the booking rules. */
    availableSlots: BookingSlot[];
}
