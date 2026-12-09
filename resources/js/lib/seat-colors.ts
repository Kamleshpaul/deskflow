/**
 * Seat colours shared by the floor map, its legend, the builder and the booking
 * pages. Values are CSS variables so light and dark themes both work; the
 * fallbacks keep the map readable before the design tokens are installed.
 */
export type SeatTone = 'free' | 'taken' | 'mine' | 'inactive' | 'partial';

export interface SeatToneColors {
    /** Fill of the seat shape. */
    fill: string;
    /** Outline (and legend swatch border). */
    stroke: string;
    /** Label text drawn on top of the fill. */
    text: string;
}

export const SEAT_TONES: Record<SeatTone, SeatToneColors> = {
    free: {
        fill: 'var(--color-seat-free, #dcfce7)',
        stroke: 'var(--color-seat-free, #16a34a)',
        text: 'var(--color-seat-free-foreground, #14532d)',
    },
    taken: {
        fill: 'var(--color-seat-taken, #ffe4e6)',
        stroke: 'var(--color-seat-taken, #e11d48)',
        text: 'var(--color-seat-taken-foreground, #881337)',
    },
    mine: {
        fill: 'var(--color-seat-mine, #dbeafe)',
        stroke: 'var(--color-seat-mine, #2563eb)',
        text: 'var(--color-seat-mine-foreground, #1e3a8a)',
    },
    inactive: {
        fill: 'var(--color-seat-inactive, #e2e8f0)',
        stroke: 'var(--color-seat-inactive, #94a3b8)',
        text: 'var(--color-seat-inactive-foreground, #475569)',
    },
    /**
     * A seat with only one half taken: free on one side, taken on the other. The fill is
     * a CSS gradient for the HTML legend; SeatShape draws the two halves itself in SVG.
     */
    partial: {
        fill: 'linear-gradient(90deg, var(--color-seat-free, #dcfce7) 50%, var(--color-seat-taken, #ffe4e6) 50%)',
        stroke: 'color-mix(in oklab, var(--color-seat-free, #16a34a) 45%, var(--color-seat-taken, #e11d48))',
        text: 'var(--color-foreground, #0f172a)',
    },
};

/** Selected seats in the builder stay clearly visible in both themes. */
export const SELECTED_TONE: SeatToneColors = {
    fill: 'color-mix(in oklab, var(--color-primary, #4f46e5) 18%, transparent)',
    stroke: 'var(--color-primary, #4f46e5)',
    text: 'var(--color-foreground, #0f172a)',
};
