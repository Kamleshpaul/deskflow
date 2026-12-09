import BarChart from '@/components/reports/BarChart';
import type { BarDatum } from '@/components/reports/BarChart';

export interface WeekdayPoint {
    weekday: number;
    label: string;
    days: number;
    seatDays: number;
    capacity: number;
    occupancy: number;
}

interface Props {
    pattern: WeekdayPoint[];
}

/** Mon–Sun average occupancy, so an admin can see which days fill up. */
export default function WeekdayPattern({ pattern }: Props) {
    const peak = Math.max(0, ...pattern.map((point) => point.occupancy));

    const data: BarDatum[] = pattern.map((point) => ({
        key: String(point.weekday),
        label: point.label,
        title: point.label,
        detail:
            point.days === 0
                ? 'Not in this range'
                : `${point.seatDays} seat-days of ${point.capacity} across ${point.days} ${point.days === 1 ? 'day' : 'days'} · ${point.occupancy}%`,
        value: point.occupancy,
        highlight: point.occupancy === peak && peak > 0,
        muted: point.days === 0,
    }));

    return <BarChart data={data} summary="Average occupancy by weekday." heightClassName="h-32" />;
}
