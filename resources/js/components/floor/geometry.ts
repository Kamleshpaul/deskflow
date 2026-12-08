import type { Rect } from '../../types/floor';

export interface Point {
    x: number;
    y: number;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

/** Rounds to the nearest whole percent when grid snapping is enabled. */
export function snapValue(value: number, enabled: boolean): number {
    return enabled ? Math.round(value) : value;
}

export function normalizeRect(a: Point, b: Point): Rect {
    return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(a.x - b.x),
        h: Math.abs(a.y - b.y),
    };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
