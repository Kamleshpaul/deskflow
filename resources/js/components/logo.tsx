import { cn } from '@/lib/utils';

/**
 * DeskFlow's armchair mark: a rounded brand tile with a simple armchair glyph.
 * The same geometry lives in public/favicon.svg.
 */
export function LogoMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 32 32" className={cn('size-8 shrink-0', className)} aria-hidden="true">
            <rect width="32" height="32" rx="8" className="fill-primary" />
            <g
                transform="translate(4 4)"
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-primary-foreground"
            >
                <path d="M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3" />
                <path d="M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z" />
                <path d="M5 18v2" />
                <path d="M19 18v2" />
            </g>
        </svg>
    );
}

export function Logo({ className }: { className?: string }) {
    return (
        <span className={cn('flex items-center gap-2 font-medium', className)}>
            <LogoMark />
            <span className="text-base tracking-tight">DeskFlow</span>
        </span>
    );
}
