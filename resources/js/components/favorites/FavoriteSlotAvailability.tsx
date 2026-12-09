import { cn } from '@/lib/utils';
import type { FavoriteSlotState, FavoriteSlotStates } from '@/types/favorites';

const HALVES = ['morning', 'afternoon'] as const;

const HALF_LABELS: Record<(typeof HALVES)[number], string> = {
    morning: 'AM',
    afternoon: 'PM',
};

const STATE_LABELS: Record<FavoriteSlotState, string> = {
    free: 'free',
    taken: 'taken',
    yours: 'yours',
};

const STATE_STYLES: Record<FavoriteSlotState, string> = {
    free: 'bg-seat-free/20 text-seat-free-foreground ring-seat-free/30',
    taken: 'bg-seat-taken/20 text-seat-taken-foreground ring-seat-taken/30',
    yours: 'bg-seat-mine/15 text-seat-mine ring-seat-mine/30',
};

/** Morning/afternoon chips for a favorite seat, mirroring the floor map's half-day view. */
export default function FavoriteSlotAvailability({
    slots,
    className,
}: {
    slots: FavoriteSlotStates | null;
    className?: string;
}) {
    if (!slots) {
        return null;
    }

    return (
        <div className={cn('flex flex-wrap items-center gap-1 text-[11px]', className)}>
            {HALVES.map((half) => {
                const state = slots[half];

                return (
                    <span
                        key={half}
                        className={cn(
                            'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ring-1 ring-inset',
                            STATE_STYLES[state],
                        )}
                    >
                        <span className="opacity-70">{HALF_LABELS[half]}</span>
                        {STATE_LABELS[state]}
                    </span>
                );
            })}
        </div>
    );
}
