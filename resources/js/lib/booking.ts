import { addDays, differenceInCalendarDays, format, isBefore, startOfDay } from 'date-fns';

import type { BookingRules, BookingSlot } from '@/types/models';

export const BOOKING_SLOTS: BookingSlot[] = ['full_day', 'morning', 'afternoon'];

export const SLOT_LABELS: Record<BookingSlot, string> = {
    full_day: 'Full day',
    morning: 'Morning',
    afternoon: 'Afternoon',
};

/**
 * Whether a wanted slot overlaps slots already booked. Mirrors Booking::conflicts on
 * the server: a full day blocks everything, a half blocks the same half and full days,
 * but a morning and an afternoon coexist.
 */
export function slotConflicts(taken: BookingSlot[], wanted: BookingSlot): boolean {
    return taken.some((existing) => {
        if (wanted === 'full_day') return true;
        if (wanted === 'morning') return existing !== 'afternoon';
        return existing !== 'morning';
    });
}

/** Weekday bit for a date, matching the company's Monday-first bitmask (Monday = 1). */
export function weekdayBit(day: Date): number {
    return 1 << ((day.getDay() + 6) % 7);
}

/** Whether a day may be booked under the company's rules (same checks the backend makes). */
export function isBookableDay(day: Date, rules: BookingRules, today: Date): boolean {
    const value = startOfDay(day);
    const start = startOfDay(today);

    if (!rules.allowPast && isBefore(value, start)) {
        return false;
    }

    if ((rules.allowedWeekdays & weekdayBit(value)) === 0) {
        return false;
    }

    return differenceInCalendarDays(value, start) <= rules.maxDaysAhead;
}

/** Every date in `[start, end]` whose weekday is selected, as `yyyy-MM-dd` strings. */
export function repeatDates(start: Date, end: Date, weekdaysMask: number): string[] {
    const dates: string[] = [];
    let current = startOfDay(start);
    const last = startOfDay(end);

    while (current <= last) {
        if (weekdaysMask & weekdayBit(current)) {
            dates.push(format(current, 'yyyy-MM-dd'));
        }
        current = addDays(current, 1);
    }

    return dates;
}

/** The viewer's own IANA timezone, or UTC when the browser can't tell. */
function viewerTimezone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

/**
 * A booking's exact window in the viewer's own time, for when they sit in another timezone than
 * the building: "Thu 15 Jan, 10:00 – Fri 16 Jan, 10:00 your time". Null when both clocks agree,
 * since the booking's date and slot already say it all.
 */
export function viewerWindow(startsAt: string, endsAt: string, buildingTimezone: string): string | null {
    const start = new Date(startsAt);
    const end = new Date(endsAt);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return null;
    }

    const options: Intl.DateTimeFormatOptions = {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    };
    const mine = new Intl.DateTimeFormat(undefined, { ...options, timeZone: viewerTimezone() });

    let theirs: Intl.DateTimeFormat;
    try {
        theirs = new Intl.DateTimeFormat(undefined, { ...options, timeZone: buildingTimezone });
    } catch {
        return null;
    }

    if (mine.format(start) === theirs.format(start) && mine.format(end) === theirs.format(end)) {
        return null;
    }

    return `${mine.format(start)} – ${mine.format(end)} your time`;
}
