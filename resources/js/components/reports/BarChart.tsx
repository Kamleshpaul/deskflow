import { cn } from '@/lib/utils';

export interface BarDatum {
    key: string;
    label: string;
    title: string;
    detail: string;
    value: number;
    highlight?: boolean;
    muted?: boolean;
}

/** Round the axis max up to a friendly value (10, 20, 25, 50, …), never below 10%. */
function niceMax(values: number[]): number {
    const peak = Math.max(10, ...values);
    if (peak <= 10) return 10;
    if (peak <= 20) return Math.ceil(peak / 5) * 5;
    if (peak <= 50) return Math.ceil(peak / 10) * 10;
    return Math.min(100, Math.ceil(peak / 20) * 20);
}

interface BarChartProps {
    data: BarDatum[];
    summary: string;
    heightClassName?: string;
    className?: string;
}

/**
 * A hand-built, accessible bar chart: one labelled bar per datum, a hover/focus tooltip and
 * the same data as a screen-reader-only table. No chart library, matching the dashboard.
 */
export default function BarChart({ data, summary, heightClassName = 'h-40', className }: BarChartProps) {
    const max = niceMax(data.map((datum) => datum.value));
    const ticks = [1, 2, 3].map((step) => Math.round((max * step) / 3));
    const labelEvery = Math.max(1, Math.ceil(data.length / 12));

    return (
        <figure className={cn('mt-3 flex flex-col gap-2', className)}>
            <div className="flex gap-2">
                <div
                    className={cn(
                        'relative w-8 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground',
                        heightClassName,
                    )}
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
                <div className={cn('relative flex-1', heightClassName)}>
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
                        {data.map((datum) => (
                            <div key={datum.key} className="group relative flex h-full flex-1 items-end">
                                <div
                                    tabIndex={0}
                                    aria-label={`${datum.title}: ${datum.value}%`}
                                    className={cn(
                                        'w-full rounded-t-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                        datum.highlight
                                            ? 'bg-primary'
                                            : datum.muted
                                              ? 'bg-muted-foreground/20 group-hover:bg-muted-foreground/35'
                                              : 'bg-primary/45 group-hover:bg-primary/70',
                                    )}
                                    style={{
                                        height: datum.value > 0 ? `${Math.max((datum.value / max) * 100, 2)}%` : '2px',
                                    }}
                                />
                                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max max-w-48 -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-[10px] text-popover-foreground hidden shadow-md group-hover:block group-focus-within:block">
                                    <p className="font-medium">{datum.title}</p>
                                    <p className="text-muted-foreground">{datum.detail}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            <div className="flex gap-1 pl-10" aria-hidden>
                {data.map((datum, index) => (
                    <span
                        key={datum.key}
                        className="min-w-0 flex-1 truncate text-center text-[10px] text-muted-foreground"
                    >
                        {index % labelEvery === 0 ? datum.label : ''}
                    </span>
                ))}
            </div>
            <div className="sr-only">
                <table>
                    <caption>{summary}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Period</th>
                            <th scope="col">Occupancy</th>
                            <th scope="col">Detail</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.map((datum) => (
                            <tr key={datum.key}>
                                <th scope="row">{datum.title}</th>
                                <td>{datum.value}%</td>
                                <td>{datum.detail}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </figure>
    );
}
