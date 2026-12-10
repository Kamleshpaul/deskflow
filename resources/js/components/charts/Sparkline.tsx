import { useId } from 'react';
import { Area, AreaChart, YAxis } from 'recharts';

import { ChartContainer } from '@/components/ui/chart';
import type { ChartConfig } from '@/components/ui/chart';
import { cn } from '@/lib/utils';

interface SparklineProps {
    values: number[];
    /** The point to mark in the accent, usually today or the latest value. Defaults to the last. */
    markIndex?: number;
    height?: number;
    /** Fixed top of the scale, such as the seat count; defaults to the largest value. */
    max?: number;
    className?: string;
}

const config = {
    value: { label: 'Value', color: 'var(--primary)' },
} satisfies ChartConfig;

/** A small decorative Recharts trend: the numbers live in the tile beside it, so it is hidden from screen readers. */
export default function Sparkline({ values, markIndex, height = 36, max, className }: SparklineProps) {
    const id = useId().replace(/:/g, '');
    const mark = markIndex ?? values.length - 1;
    const data = values.map((value, index) => ({ index, value }));

    if (values.length < 2) return null;

    return (
        <div aria-hidden className={cn('w-full', className)}>
            <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
                <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 2, left: 6 }}>
                    <defs>
                        <linearGradient id={`${id}-spark`} x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.18} />
                            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <YAxis hide domain={[0, Math.max(max ?? 0, ...values, 1)]} />
                    <Area
                        dataKey="value"
                        type="monotone"
                        stroke="var(--color-value)"
                        strokeOpacity={0.55}
                        strokeWidth={2}
                        fill={`url(#${id}-spark)`}
                        isAnimationActive={false}
                        activeDot={false}
                        dot={(props: { cx?: number; cy?: number; index?: number }) =>
                            props.index === mark ? (
                                <circle
                                    key={props.index}
                                    cx={props.cx}
                                    cy={props.cy}
                                    r={4}
                                    fill="var(--primary)"
                                    stroke="var(--card)"
                                    strokeWidth={2}
                                />
                            ) : (
                                <g key={props.index} />
                            )
                        }
                    />
                </AreaChart>
            </ChartContainer>
        </div>
    );
}
