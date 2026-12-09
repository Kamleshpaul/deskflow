import { router } from '@inertiajs/react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { BookingSlot } from '@/types/models';

/**
 * Posts a one-click booking for a favorite seat, with per-seat pending state. The server's
 * flash message reports the outcome, so this only surfaces transport/validation errors.
 */
export function useQuickBook(date: string) {
    const [pendingSeat, setPendingSeat] = useState<number | null>(null);

    function bookSeat(seatId: number, seatLabel: string, slot?: BookingSlot) {
        router.post('/bookings', slot ? { seat_id: seatId, date, slot } : { seat_id: seatId, date }, {
            preserveScroll: true,
            onStart: () => setPendingSeat(seatId),
            onError: () => toast.error(`Seat ${seatLabel} could not be booked. Pick another one.`),
            onFinish: () => setPendingSeat(null),
        });
    }

    return { bookSeat, pendingSeat };
}
