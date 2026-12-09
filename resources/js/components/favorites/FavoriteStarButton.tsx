import { router } from '@inertiajs/react';
import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Props {
    seatId: number;
    seatLabel: string;
    favorite: boolean;
    onToggled?: (favorite: boolean) => void;
    className?: string;
}

/**
 * Stars or unstars a seat. The icon flips immediately (optimistic) and rolls back if the
 * server rejects the change, while Inertia keeps the scroll position.
 */
export default function FavoriteStarButton({ seatId, seatLabel, favorite, onToggled, className }: Props) {
    const [active, setActive] = useState(favorite);
    const [pending, setPending] = useState(false);

    useEffect(() => {
        setActive(favorite);
    }, [favorite]);

    function toggle() {
        const next = !active;
        setActive(next);
        onToggled?.(next);
        setPending(true);

        const options = {
            preserveScroll: true,
            preserveState: true,
            onError: (errors: Record<string, string>) => {
                setActive(!next);
                onToggled?.(!next);
                toast.error(
                    errors.seat_id ??
                        `Could not ${next ? 'add' : 'remove'} ${seatLabel} ${next ? 'to' : 'from'} favorites.`,
                );
            },
            onFinish: () => setPending(false),
        };

        if (next) {
            router.post(`/favorites/${seatId}`, {}, options);
        } else {
            router.delete(`/favorites/${seatId}`, options);
        }
    }

    return (
        <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={active}
            aria-label={active ? `Remove ${seatLabel} from favorites` : `Add ${seatLabel} to favorites`}
            onClick={toggle}
            disabled={pending}
            className={cn('gap-1.5', active && 'border-warning/50 bg-warning/10', className)}
        >
            <Star className={cn(active && 'fill-warning text-warning')} aria-hidden />
            {active ? 'Favorited' : 'Favorite'}
        </Button>
    );
}
