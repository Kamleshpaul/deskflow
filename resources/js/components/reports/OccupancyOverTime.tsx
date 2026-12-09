import { format, parseISO } from 'date-fns';

import BarChart from '@/components/reports/BarChart';
import type { BarDatum } from '@/components/reports/BarChart';

export interface DailyPoint {
    date: string;
    bookings: number;
    seatDays: number;
    total: number;
    occupancy: number;
}

interface Props {
    daily: DailyPoint[];
    bucket: 'day' | 'week';
}

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

/** Seven included days per bucket, labelled by their first day. */
function weekly(daily: DailyPoint[]): DailyPoint[] {
    const buckets: DailyPoint[] = [];

    for (let index = 0; index < daily.length; index += 7) {
        const chunk = daily.slice(index, index + 7);
        const seatDays = chunk.reduce((sum, day) => sum + day.seatDays, 0);
        const total = chunk.reduce((sum, day) => sum + day.total, 0);
        const bookings = chunk.reduce((sum, day) => sum + day.bookings, 0);

        buckets.push({
            date: chunk[0].date,
            bookings,
            seatDays: round1(seatDays),
            total,
            occupancy: total > 0 ? round1((seatDays / total) * 100) : 0,
        });
    }

    return buckets;
}

export default function OccupancyOverTime({ daily, bucket }: Props) {
    const points = bucket === 'week' ? weekly(daily) : daily;

    const data: BarDatum[] = points.map((point, index) => {
        const start = parseISO(point.date);
        const title =
            bucket === 'week'
                ? `${format(start, 'd MMM')} – ${format(parseISO(daily[Math.min(index * 7 + 6, daily.length - 1)].date), 'd MMM')}`
                : format(start, 'EEE d MMM');

        return {
            key: point.date,
            label: format(start, bucket === 'week' ? 'd MMM' : 'EEEEE'),
            title,
            detail: `${point.seatDays} seat-days of ${point.total} · ${point.occupancy}%`,
            value: point.occupancy,
        };
    });

    const average = points.length ? round1(points.reduce((sum, point) => sum + point.occupancy, 0) / points.length) : 0;

    return (
        <BarChart
            data={data}
            summary={`Occupancy for ${points.length} ${bucket === 'week' ? 'weeks' : 'days'}: average ${average}%.`}
        />
    );
}
