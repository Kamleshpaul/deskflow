import type { Rect, Seat } from '../../types/room';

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

/** Axis-aligned bounds of a (possibly rotated) seat, in plan percentages. */
export function seatBounds(seat: Seat): Rect {
    if (!seat.rotation) return { x: seat.x, y: seat.y, w: seat.w, h: seat.h };
    const angle = (seat.rotation * Math.PI) / 180;
    const cx = seat.x + seat.w / 2;
    const cy = seat.y + seat.h / 2;
    const corners = [
        { x: -seat.w / 2, y: -seat.h / 2 },
        { x: seat.w / 2, y: -seat.h / 2 },
        { x: seat.w / 2, y: seat.h / 2 },
        { x: -seat.w / 2, y: seat.h / 2 },
    ].map((corner) => ({
        x: cx + corner.x * Math.cos(angle) - corner.y * Math.sin(angle),
        y: cy + corner.x * Math.sin(angle) + corner.y * Math.cos(angle),
    }));
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

/**
 * Where to put a new row of `count` seats: lines from the top left, each on the first height where
 * the whole line clears the seats already there. A plan with no line left takes single gaps, and a
 * full plan overlaps with a small offset so the new seats can still be told apart and moved.
 */
export function rowPositions(
    existing: Rect[],
    size: { w: number; h: number },
    count: number,
    spacing: number,
): Point[] {
    const margin = 6;
    const perLine = Math.floor((100 - 2 * margin - size.w) / spacing) + 1;
    const positions: Point[] = [];
    let taken = existing;

    const isFree = (point: Point) => !taken.some((rect) => rectsIntersect({ ...point, ...size }, rect));
    const place = (points: Point[]) => {
        positions.push(...points);
        taken = [...taken, ...points.map((point) => ({ ...point, ...size }))];
    };

    let y = margin;
    while (positions.length < count && y + size.h <= 100) {
        const line = Array.from({ length: Math.min(perLine, count - positions.length) }, (_, index) => ({
            x: margin + index * spacing,
            y,
        }));
        if (line.every(isFree)) {
            place(line);
            y += size.h + 4;
        } else {
            y += 1;
        }
    }

    for (let gapY = 0; positions.length < count && gapY + size.h <= 100; gapY += 1) {
        for (let gapX = 0; positions.length < count && gapX + size.w <= 100; gapX += 1) {
            if (isFree({ x: gapX, y: gapY })) place([{ x: gapX, y: gapY }]);
        }
    }

    for (let extra = 0; positions.length < count; extra += 1) {
        positions.push({
            x: clamp(margin + extra * 2, 0, 100 - size.w),
            y: clamp(margin + extra * 2, 0, 100 - size.h),
        });
    }

    return positions;
}
