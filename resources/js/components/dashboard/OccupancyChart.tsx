import { format, getDay, parseISO } from 'date-fns';

import AreaTrend from '@/components/charts/AreaTrend';
import type { TrendPoint } from '@/components/charts/AreaTrend';

export interface OccupancyDay {
    date: string;
    booked: number;
    total: number;
    occupancy: number;
    isToday: boolean;
}

interface OccupancyChartProps {
    days: OccupancyDay[];
    className?: string;
}

function seats(value: number): string {
    return String(Math.round(value * 10) / 10);
}

/** Last week to the week ahead, with today marked and the days ahead drawn as still filling up. */
export default function OccupancyChart({ days, className }: OccupancyChartProps) {
    const todayIndex = days.findIndex((day) => day.isToday);

    const points: TrendPoint[] = days.map((day) => {
        const date = parseISO(day.date);

        return {
            key: day.date,
            axisLabel: format(date, 'EEEEE'),
            title: `${format(date, 'EEEE d MMM')}${day.isToday ? ' · today' : ''}`,
            value: day.occupancy,
            detail: `${seats(day.booked)} of ${day.total} seats booked`,
            quiet: [0, 6].includes(getDay(date)),
        };
    });

    const past = todayIndex >= 0 ? days.slice(0, todayIndex + 1) : days;
    const average = past.length ? Math.round(past.reduce((sum, day) => sum + day.occupancy, 0) / past.length) : 0;
    const peak = days.reduce<OccupancyDay | null>(
        (best, day) => (best === null || day.occupancy > best.occupancy ? day : best),
        null,
    );
    const summary = `Occupancy for ${days.length} days: average ${average}% up to today, peak ${
        peak ? `${peak.occupancy}% on ${format(parseISO(peak.date), 'EEE d MMM')}` : 'n/a'
    }.`;

    return (
        <AreaTrend
            className={className}
            points={points}
            summary={summary}
            highlightKey={todayIndex >= 0 ? days[todayIndex].date : undefined}
            aheadFromKey={todayIndex >= 0 ? days[todayIndex + 1]?.date : undefined}
            aheadLabel="Booked so far"
        />
    );
}
