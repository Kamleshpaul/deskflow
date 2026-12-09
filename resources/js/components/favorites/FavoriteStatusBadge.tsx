import { Badge } from '@/components/ui/badge';
import { SEAT_TONES } from '@/lib/seat-colors';
import { cn } from '@/lib/utils';
import type { FavoriteSeatStatus } from '@/types/favorites';

const LABELS: Record<FavoriteSeatStatus, string> = {
    free: 'Free',
    partly: 'Partly',
    taken: 'Taken',
    yours: 'Yours',
    inactive: 'Unavailable',
};

const STYLES: Record<FavoriteSeatStatus, string> = {
    free: 'border-seat-free/40 bg-seat-free/20 text-seat-free-foreground',
    partly: 'border-seat-free/40 bg-seat-free/15 text-foreground',
    taken: 'border-seat-taken/40 bg-seat-taken/20 text-seat-taken-foreground',
    yours: 'border-seat-mine/40 bg-seat-mine/15 text-seat-mine',
    inactive: 'border-border bg-muted text-muted-foreground',
};

export default function FavoriteStatusBadge({ status, className }: { status: FavoriteSeatStatus; className?: string }) {
    return (
        <Badge variant="outline" className={cn('gap-1 font-medium', STYLES[status], className)}>
            {status === 'partly' && (
                <span
                    aria-hidden
                    className="inline-block size-2 rounded-[2px] ring-1 ring-foreground/10"
                    style={{ background: SEAT_TONES.partial.fill }}
                />
            )}
            {LABELS[status]}
        </Badge>
    );
}
