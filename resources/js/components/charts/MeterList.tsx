import { cn } from '@/lib/utils';

export interface MeterRow {
    key: string | number;
    name: string;
    sub?: string;
    /** 0–100. */
    value: number;
    /** The figure at the end of the row, such as "16/17 · 94%". */
    figure: string;
}

interface MeterListProps {
    rows: MeterRow[];
    label: string;
    className?: string;
}

/**
 * One ratio per named row: name, bar and figure, with the bars aligned. The track is a light step
 * of the same blue so the fill reads against its own whole.
 */
export default function MeterList({ rows, label, className }: MeterListProps) {
    return (
        <ul className={cn('@container flex flex-col gap-4', className)} aria-label={label}>
            {rows.map((row) => (
                <li
                    key={row.key}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 @lg:grid-cols-[minmax(8rem,12rem)_1fr_auto]"
                >
                    <span className="min-w-0 truncate text-sm font-medium">
                        {row.name}
                        {row.sub && <span className="ml-1 font-normal text-muted-foreground">· {row.sub}</span>}
                    </span>
                    <span
                        role="meter"
                        aria-valuenow={row.value}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${row.name}: ${row.figure}`}
                        className="col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-primary/12 @lg:col-span-1 @lg:row-start-auto"
                    >
                        <span
                            className="block h-full rounded-full bg-primary transition-[width] duration-500"
                            style={{ width: `${Math.min(Math.max(row.value, 0), 100)}%` }}
                        />
                    </span>
                    <span className="col-start-2 row-start-1 text-right text-xs text-muted-foreground tabular-nums @lg:col-start-auto @lg:row-start-auto">
                        {row.figure}
                    </span>
                </li>
            ))}
        </ul>
    );
}
