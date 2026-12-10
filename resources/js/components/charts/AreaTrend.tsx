import { useId } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceDot, XAxis, YAxis } from 'recharts';

import { niceMax, ticks } from '@/components/charts/scale';
import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import type { ChartConfig } from '@/components/ui/chart';
import { cn } from '@/lib/utils';

export interface TrendPoint {
    key: string;
    /** Short label under the axis (one letter, or "4 Dec"). */
    axisLabel: string;
    /** Full label for the tooltip and the table view. */
    title: string;
    value: number;
    /** Secondary tooltip line, such as "23 of 34 seats". */
    detail?: string;
    /** A quiet day, such as a weekend: its axis label is dimmed. */
    quiet?: boolean;
}

interface AreaTrendProps {
    points: TrendPoint[];
    /** One sentence for screen readers and the table caption. */
    summary: string;
    /** The point the story is about (today, the peak): marked and labelled on the chart. */
    highlightKey?: string;
    /** Points from this key on are still filling up, so they draw lighter on a tinted band. */
    aheadFromKey?: string;
    aheadLabel?: string;
    /** Chart height in px, axis included. */
    height?: number;
    /** Widest axis label in px, so labels thin out before they collide. */
    axisLabelWidth?: number;
    format?: (value: number) => string;
    className?: string;
}

interface Row extends TrendPoint {
    past: number | null;
    ahead: number | null;
}

const percent = (value: number) => `${value}%`;

const config = {
    past: { label: 'Occupancy', color: 'var(--primary)' },
    ahead: { label: 'Booked so far', color: 'var(--primary)' },
} satisfies ChartConfig;

/**
 * One series over time with Recharts: a 2px line over a soft wash, hairline grid, a crosshair
 * tooltip that snaps to the nearest point, the highlighted point labelled, and the same numbers as a
 * screen-reader table. Arrow keys move the tooltip (Recharts' accessibility layer).
 */
export default function AreaTrend({
    points,
    summary,
    highlightKey,
    aheadFromKey,
    aheadLabel = 'Booked so far',
    height = 200,
    axisLabelWidth = 18,
    format = percent,
    className,
}: AreaTrendProps) {
    const id = useId().replace(/:/g, '');
    const max = niceMax(points.map((point) => point.value));

    const aheadIndex = aheadFromKey ? points.findIndex((point) => point.key === aheadFromKey) : -1;
    // Both halves share the last known point so the line stays continuous.
    const rows: Row[] = points.map((point, index) => ({
        ...point,
        past: aheadIndex < 0 || index < aheadIndex ? point.value : null,
        ahead: aheadIndex >= 0 && index >= aheadIndex - 1 ? point.value : null,
    }));
    const byKey = new Map(points.map((point) => [point.key, point]));
    const highlight = highlightKey ? byKey.get(highlightKey) : undefined;
    const lastKey = points[points.length - 1]?.key;

    return (
        <figure className={cn('flex flex-col', className)}>
            <ChartContainer
                config={config}
                className="aspect-auto w-full"
                style={{ height }}
                role="img"
                aria-label={summary}
            >
                <AreaChart data={rows} margin={{ top: 30, right: 12, bottom: 0, left: 0 }} accessibilityLayer>
                    <defs>
                        <linearGradient id={`${id}-wash`} x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.24} />
                            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
                        </linearGradient>
                    </defs>

                    <CartesianGrid vertical={false} stroke="var(--border)" />

                    {aheadIndex > 0 && lastKey && (
                        <ReferenceArea
                            x1={aheadFromKey}
                            x2={lastKey}
                            fill="var(--muted)"
                            fillOpacity={0.9}
                            ifOverflow="extendDomain"
                            label={{
                                value: aheadLabel,
                                position: 'insideTopRight',
                                fill: 'var(--muted-foreground)',
                                fontSize: 10,
                                offset: 6,
                            }}
                        />
                    )}

                    <XAxis
                        dataKey="key"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        // Short labels (one letter a day) all fit; longer ones thin out before colliding.
                        interval={axisLabelWidth <= 18 ? 0 : 'preserveStartEnd'}
                        minTickGap={Math.max(axisLabelWidth - 12, 4)}
                        tick={({ x, y, payload }) => {
                            const point = byKey.get(String(payload.value));
                            const isHighlight = point?.key === highlightKey;

                            return (
                                <text
                                    x={x}
                                    y={y}
                                    dy="0.71em"
                                    textAnchor="middle"
                                    className={cn(
                                        'text-[10px]',
                                        isHighlight
                                            ? 'fill-foreground font-semibold'
                                            : point?.quiet
                                              ? 'fill-muted-foreground/60'
                                              : 'fill-muted-foreground',
                                    )}
                                >
                                    {point?.axisLabel ?? ''}
                                </text>
                            );
                        }}
                    />
                    <YAxis
                        width={40}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, max]}
                        ticks={ticks(max)}
                        tickFormatter={format}
                        tick={{ fontSize: 10 }}
                    />

                    <ChartTooltip
                        cursor={{ stroke: 'var(--foreground)', strokeOpacity: 0.2, strokeWidth: 1 }}
                        content={({ active, payload }) => {
                            const row = payload?.[0]?.payload as Row | undefined;
                            if (!active || !row) return null;

                            return (
                                <div className="w-max min-w-28 rounded-lg border bg-popover px-2.5 py-2 text-popover-foreground shadow-lg">
                                    <p className="text-base leading-tight font-semibold">{format(row.value)}</p>
                                    <p className="text-[11px] text-muted-foreground">{row.title}</p>
                                    {row.detail && <p className="text-[11px] text-muted-foreground">{row.detail}</p>}
                                </div>
                            );
                        }}
                    />

                    <Area
                        dataKey="past"
                        type="monotone"
                        stroke="var(--color-past)"
                        strokeWidth={2}
                        fill={`url(#${id}-wash)`}
                        connectNulls={false}
                        isAnimationActive={false}
                        activeDot={{ r: 4.5, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }}
                    />
                    {aheadIndex >= 0 && (
                        <Area
                            dataKey="ahead"
                            type="monotone"
                            stroke="var(--color-ahead)"
                            strokeOpacity={0.45}
                            strokeWidth={2}
                            fill={`url(#${id}-wash)`}
                            fillOpacity={0.45}
                            connectNulls={false}
                            isAnimationActive={false}
                            activeDot={{ r: 4.5, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }}
                        />
                    )}

                    {highlight && (
                        <ReferenceDot
                            x={highlight.key}
                            y={highlight.value}
                            ifOverflow="visible"
                            shape={(props: { cx?: number; cy?: number }) => (
                                <HighlightMark cx={props.cx ?? 0} cy={props.cy ?? 0} text={format(highlight.value)} />
                            )}
                        />
                    )}
                </AreaChart>
            </ChartContainer>

            {/* A table can't be shrunk by sr-only itself, so a hidden wrapper holds it. */}
            <div className="sr-only">
                <table>
                    <caption>{summary}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Day</th>
                            <th scope="col">Value</th>
                            <th scope="col">Detail</th>
                        </tr>
                    </thead>
                    <tbody>
                        {points.map((point) => (
                            <tr key={point.key}>
                                <th scope="row">{point.title}</th>
                                <td>{format(point.value)}</td>
                                <td>{point.detail ?? ''}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </figure>
    );
}

/** The highlighted point: a ringed dot with its value in a small pill above it. */
function HighlightMark({ cx, cy, text }: { cx: number; cy: number; text: string }) {
    const width = text.length * 6.5 + 14;

    return (
        <g>
            <rect x={cx - width / 2} y={cy - 32} width={width} height={20} rx={10} className="fill-foreground" />
            <text
                x={cx}
                y={cy - 22}
                dy="0.35em"
                textAnchor="middle"
                className="fill-background text-[11px] font-semibold"
            >
                {text}
            </text>
            <circle cx={cx} cy={cy} r={5} fill="var(--primary)" stroke="var(--card)" strokeWidth={2} />
        </g>
    );
}
