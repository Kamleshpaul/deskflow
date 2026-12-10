import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from 'recharts';

import { niceMax, ticks } from '@/components/charts/scale';
import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import type { ChartConfig } from '@/components/ui/chart';
import { cn } from '@/lib/utils';

export interface Column {
    key: string;
    label: string;
    title: string;
    value: number;
    detail?: string;
    /** The column the story is about: full accent and a value on its cap. */
    highlight?: boolean;
    /** No data for this column. */
    empty?: boolean;
}

interface ColumnChartProps {
    columns: Column[];
    summary: string;
    /** Chart height in px, axis included. */
    height?: number;
    format?: (value: number) => string;
    className?: string;
}

const percent = (value: number) => `${value}%`;

const config = {
    value: { label: 'Occupancy', color: 'var(--primary)' },
} satisfies ChartConfig;

/**
 * Thin Recharts columns (24px at most) with 4px rounded tops on a hairline grid. The highlighted
 * column carries the accent and its value; the rest sit one step lighter in the same blue.
 */
export default function ColumnChart({ columns, summary, height = 200, format = percent, className }: ColumnChartProps) {
    const max = niceMax(columns.map((column) => column.value));

    return (
        <figure className={cn('flex flex-col', className)}>
            <ChartContainer
                config={config}
                className="aspect-auto w-full"
                style={{ height }}
                role="img"
                aria-label={summary}
            >
                <BarChart data={columns} margin={{ top: 24, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        interval={0}
                        tick={{ fontSize: 10 }}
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
                        cursor={{ fill: 'var(--muted)', radius: 6 }}
                        content={({ active, payload }) => {
                            const column = payload?.[0]?.payload as Column | undefined;
                            if (!active || !column) return null;

                            return (
                                <div className="w-max max-w-56 rounded-lg border bg-popover px-2.5 py-2 text-popover-foreground shadow-lg">
                                    <p className="text-base leading-tight font-semibold">
                                        {column.empty ? '–' : format(column.value)}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">{column.title}</p>
                                    {column.detail && (
                                        <p className="text-[11px] text-muted-foreground">{column.detail}</p>
                                    )}
                                </div>
                            );
                        }}
                    />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                        {columns.map((column) => (
                            <Cell
                                key={column.key}
                                fill={
                                    column.empty
                                        ? 'var(--muted-foreground)'
                                        : column.highlight
                                          ? 'var(--color-value)'
                                          : 'var(--chart-2)'
                                }
                                fillOpacity={column.empty ? 0.2 : 1}
                            />
                        ))}
                        <LabelList
                            dataKey="value"
                            position="top"
                            offset={8}
                            content={({ x, y, width, index }) => {
                                const column = typeof index === 'number' ? columns[index] : undefined;
                                if (!column?.highlight || column.empty) return null;

                                return (
                                    <text
                                        x={Number(x) + Number(width) / 2}
                                        y={Number(y) - 8}
                                        textAnchor="middle"
                                        className="fill-foreground text-[11px] font-semibold"
                                    >
                                        {format(column.value)}
                                    </text>
                                );
                            }}
                        />
                    </Bar>
                </BarChart>
            </ChartContainer>

            {/* A table can't be shrunk by sr-only itself, so a hidden wrapper holds it. */}
            <div className="sr-only">
                <table>
                    <caption>{summary}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Period</th>
                            <th scope="col">Value</th>
                            <th scope="col">Detail</th>
                        </tr>
                    </thead>
                    <tbody>
                        {columns.map((column) => (
                            <tr key={column.key}>
                                <th scope="row">{column.title}</th>
                                <td>{format(column.value)}</td>
                                <td>{column.detail ?? ''}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </figure>
    );
}
