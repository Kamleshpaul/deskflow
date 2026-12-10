import ColumnChart from '@/components/charts/ColumnChart';
import type { Column } from '@/components/charts/ColumnChart';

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

    const columns: Column[] = pattern.map((point) => ({
        key: String(point.weekday),
        label: point.label,
        title: point.label,
        detail:
            point.days === 0
                ? 'Not in this range'
                : `${point.seatDays} seat-days of ${point.capacity} across ${point.days} ${point.days === 1 ? 'day' : 'days'}`,
        value: point.occupancy,
        highlight: point.occupancy === peak && peak > 0,
        empty: point.days === 0,
    }));

    return <ColumnChart columns={columns} summary="Average occupancy by weekday." height={172} />;
}
