import { ChevronDown, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SLOT_LABELS } from '@/lib/booking';
import type { FavoriteSeatSummary } from '@/types/favorites';
import { useQuickBook } from './use-quick-book';

interface Props {
    favorite: FavoriteSeatSummary;
    date: string;
    canBook: boolean;
    hasBooking: boolean;
}

/**
 * Books a favorite seat in one click when only one slot is left, or lets the viewer pick a
 * slot when several are. Options come from the server, so they already follow the same
 * conflict rules as Booking::book_slot. With half days off the legacy "one booking a day"
 * block still applies.
 */
export default function FavoriteQuickBook({ favorite, date, canBook, hasBooking }: Props) {
    const { bookSeat, pendingSeat } = useQuickBook(date);
    const options = favorite.availableSlots;
    const pending = pendingSeat === favorite.seatId;
    const legacyBlocked = favorite.slots === null && hasBooking;
    const disabled = !canBook || legacyBlocked || pending;
    const title = !canBook
        ? "Bookings aren't open for this day."
        : legacyBlocked
          ? 'You already have a seat booked for this day.'
          : undefined;

    if (!favorite.isActive) {
        return null;
    }

    if (options.length === 0) {
        // Half days off keeps the old disabled hint when the viewer already booked that day.
        if (favorite.slots !== null || favorite.status !== 'free') {
            return null;
        }

        return (
            <Button size="sm" disabled title={title ?? 'You already have a seat booked for this day.'}>
                Book
            </Button>
        );
    }

    if (options.length === 1) {
        const slot = options[0];

        return (
            <Button
                size="sm"
                disabled={disabled}
                title={title}
                onClick={() => bookSeat(favorite.seatId, favorite.seatLabel, slot)}
            >
                {pending ? (
                    <>
                        <Loader2 className="animate-spin" aria-hidden /> Booking…
                    </>
                ) : slot === 'full_day' ? (
                    'Book'
                ) : (
                    `Book ${SLOT_LABELS[slot].toLowerCase()}`
                )}
            </Button>
        );
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={disabled} title={title}>
                    {pending ? (
                        <>
                            <Loader2 className="animate-spin" aria-hidden /> Booking…
                        </>
                    ) : (
                        <>
                            Book <ChevronDown aria-hidden />
                        </>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
                {options.map((slot) => (
                    <DropdownMenuItem key={slot} onSelect={() => bookSeat(favorite.seatId, favorite.seatLabel, slot)}>
                        {SLOT_LABELS[slot]}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
