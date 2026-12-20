export type SeatKind = 'desk' | 'standing' | 'room';

export const SEAT_KIND_LABELS: Record<SeatKind, string> = {
    desk: 'Desk',
    standing: 'Standing desk',
    room: 'Meeting room',
};

/**
 * A seat on a room plan. Geometry (x, y, w, h) is expressed as a percentage of
 * the plan (0–100), so the same layout scales to any rendered size.
 */
export interface Seat {
    id: number | string;
    label: string;
    kind: SeatKind;
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    amenities: string[];
    is_active: boolean;
    /** Marked when the viewer starred this seat (view mode only). */
    is_favorite?: boolean;
}

export type SeatStatus = 'free' | 'taken' | 'mine' | 'inactive' | 'selected' | 'partial';

/** A rectangle in plan percentages. */
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export type BuilderTool = 'select' | 'desk' | 'room' | 'pan';

export const SEAT_AMENITIES = ['monitor', 'dock', 'standing', 'window'] as const;

export type SeatAmenity = (typeof SEAT_AMENITIES)[number];
