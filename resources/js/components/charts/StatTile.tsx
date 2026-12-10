import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface Delta {
    /** Signed change; 0 shows as flat. */
    value: number;
    /** How to print the change, such as "+4" or "+3.2 pts". */
    text: string;
    /** What it is compared with, such as "vs last Thu". */
    against: string;
}

interface StatTileProps {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon: LucideIcon;
    delta?: Delta | null;
    /** A sparkline or meter under the number. */
    children?: ReactNode;
    className?: string;
}

/**
 * Label, a big proportional-figure value, an optional change against a named period and an
 * optional trend. Changes stay neutral in color: more bookings is neither good nor bad.
 */
export default function StatTile({ label, value, hint, icon: Icon, delta, children, className }: StatTileProps) {
    const DeltaIcon = !delta || delta.value === 0 ? Minus : delta.value > 0 ? ArrowUpRight : ArrowDownRight;

    return (
        <Card className={cn('h-full', className)}>
            <CardContent className="flex h-full flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">{label}</p>
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                </div>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <p className="text-3xl font-semibold tracking-tight">{value}</p>
                    {delta && (
                        <p className="flex items-center gap-0.5 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-muted px-1.5 py-0.5 font-medium text-foreground">
                                <DeltaIcon className="size-3" aria-hidden />
                                {delta.text}
                            </span>
                            <span className="ml-1">{delta.against}</span>
                        </p>
                    )}
                </div>
                {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
                {children && <div className="mt-auto">{children}</div>}
            </CardContent>
        </Card>
    );
}
