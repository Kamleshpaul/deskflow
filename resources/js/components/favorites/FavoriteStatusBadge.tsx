import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { FavoriteSeatStatus } from '@/types/favorites';

const LABELS: Record<FavoriteSeatStatus, string> = {
    free: 'Free',
    taken: 'Taken',
    yours: 'Yours',
    inactive: 'Unavailable',
};

const STYLES: Record<FavoriteSeatStatus, string> = {
    free: 'border-seat-free/40 bg-seat-free/20 text-seat-free-foreground',
    taken: 'border-seat-taken/40 bg-seat-taken/20 text-seat-taken-foreground',
    yours: 'border-seat-mine/40 bg-seat-mine/15 text-seat-mine',
    inactive: 'border-border bg-muted text-muted-foreground',
};

export default function FavoriteStatusBadge({ status, className }: { status: FavoriteSeatStatus; className?: string }) {
    return (
        <Badge variant="outline" className={cn('font-medium', STYLES[status], className)}>
            {LABELS[status]}
        </Badge>
    );
}
