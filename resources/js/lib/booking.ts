import { differenceInCalendarDays, isBefore, startOfDay } from 'date-fns';

import type { BookingRules } from '@/types/models';

/** Whether a day may be booked under the company's rules (same checks the backend makes). */
export function isBookableDay(day: Date, rules: BookingRules, today: Date): boolean {
    const value = startOfDay(day);
    const start = startOfDay(today);

    if (!rules.allowPast && isBefore(value, start)) {
        return false;
    }

    const weekdayBit = 1 << ((value.getDay() + 6) % 7);
    if ((rules.allowedWeekdays & weekdayBit) === 0) {
        return false;
    }

    return differenceInCalendarDays(value, start) <= rules.maxDaysAhead;
}
