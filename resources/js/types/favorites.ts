export type FavoriteSeatStatus = 'free' | 'taken' | 'yours' | 'inactive';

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
}
