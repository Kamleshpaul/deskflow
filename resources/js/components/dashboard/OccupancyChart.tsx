import { format, getDay, parseISO } from 'date-fns';

import { cn } from '@/lib/utils';

export interface OccupancyDay {
    date: string;
    booked: number;
    total: number;
    occupancy: number;
    isToday: boolean;
}

/** Round the axis max up to a friendly value (10, 20, 25, 50, …), never below 10%. */
function niceMax(values: number[]): number {
    const peak = Math.max(10, ...values);
    if (peak <= 10) return 10;
    if (peak <= 20) return Math.ceil(peak / 5) * 5;
    if (peak <= 50) return Math.ceil(peak / 10) * 10;
    return Math.min(100, Math.ceil(peak / 20) * 20);
}

interface OccupancyChartProps {
    days: OccupancyDay[];
    className?: string;
}

export default function OccupancyChart({ days, className }: OccupancyChartProps) {
    const max = niceMax(days.map((day) => day.occupancy));
    const ticks = [1, 2, 3].map((step) => Math.round((max * step) / 3));
    const peak = days.reduce<OccupancyDay | null>(
        (best, day) => (best === null || day.occupancy > best.occupancy ? day : best),
        null,
    );
    const average = days.length ? Math.round(days.reduce((sum, day) => sum + day.occupancy, 0) / days.length) : 0;
    const summary = `Occupancy for ${days.length} days: average ${average}%, peak ${
        peak ? `${peak.occupancy}% on ${format(parseISO(peak.date), 'EEE d MMM')}` : 'n/a'
    }.`;

    return (
        <figure className={cn('flex flex-col gap-2', className)}>
            <div className="flex gap-2">
                <div
                    className="relative h-40 w-8 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground"
                    aria-hidden
                >
                    {ticks.map((tick) => (
                        <span
                            key={tick}
                            className="absolute right-0 -translate-y-1/2"
                            style={{ bottom: `${(tick / max) * 100}%` }}
                        >
                            {tick}%
                        </span>
                    ))}
                    <span className="absolute right-0 bottom-0">0%</span>
                </div>
                <div className="relative h-40 flex-1">
                    <div aria-hidden className="absolute inset-0">
                        {ticks.map((tick) => (
                            <div
                                key={tick}
                                className="absolute inset-x-0 border-t border-dashed border-border/70"
                                style={{ bottom: `${(tick / max) * 100}%` }}
                            />
                        ))}
                        <div className="absolute inset-x-0 bottom-0 border-t border-border" />
                    </div>
                    <div className="absolute inset-0 flex items-end gap-1">
                        {days.map((day) => {
                            const weekend = [0, 6].includes(getDay(parseISO(day.date)));
                            const height = day.occupancy > 0 ? Math.max((day.occupancy / max) * 100, 2) : 0.75;
                            return (
                                <div key={day.date} className="group relative flex h-full flex-1 items-end">
                                    <div
                                        tabIndex={0}
                                        aria-label={`${format(parseISO(day.date), 'EEE d MMM')}: ${day.occupancy}%, ${day.booked} of ${day.total} seats booked`}
                                        className={cn(
                                            'w-full rounded-t-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                            day.isToday
                                                ? 'bg-primary'
                                                : weekend
                                                  ? 'bg-muted-foreground/25 group-hover:bg-muted-foreground/40'
                                                  : 'bg-primary/45 group-hover:bg-primary/70',
                                        )}
                                        style={{ height: `${height}%` }}
                                    />
                                    <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-[10px] text-popover-foreground hidden shadow-md group-hover:block group-focus-within:block">
                                        <p className="font-medium">
                                            {format(parseISO(day.date), 'EEE d MMM')}
                                            {day.isToday ? ' · today' : ''}
                                        </p>
                                        <p className="text-muted-foreground">
                                            {day.booked}/{day.total} seats · {day.occupancy}%
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
            <div className="flex gap-1 pl-10" aria-hidden>
                {days.map((day) => (
                    <span
                        key={day.date}
                        className={cn(
                            'flex-1 text-center text-[10px]',
                            day.isToday ? 'font-semibold text-foreground' : 'text-muted-foreground',
                        )}
                    >
                        {format(parseISO(day.date), 'EEEEE')}
                    </span>
                ))}
            </div>
            <div className="sr-only">
                <table>
                    <caption>{summary}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Date</th>
                            <th scope="col">Booked</th>
                            <th scope="col">Seats</th>
                            <th scope="col">Occupancy</th>
                        </tr>
                    </thead>
                    <tbody>
                        {days.map((day) => (
                            <tr key={day.date}>
                                <th scope="row">{format(parseISO(day.date), 'EEE d MMM')}</th>
                                <td>{day.booked}</td>
                                <td>{day.total}</td>
                                <td>{day.occupancy}%</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <figcaption className="flex flex-wrap items-center gap-3 pl-10 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-primary" /> Today
                </span>
                <span className="flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-primary/45" /> Weekday
                </span>
                <span className="flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-muted-foreground/25" /> Weekend
                </span>
            </figcaption>
        </figure>
    );
}
