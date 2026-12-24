import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef } from 'react';

import { useCompanyChannel } from '@/hooks/use-company-channel';
import type { SharedProps } from '@/types/auth';
import type { FavoriteSeatSummary } from '@/types/favorites';
import FavoriteSeatsSection from './FavoriteSeatsSection';

interface Props {
    favorites: FavoriteSeatSummary[];
    date: string;
    canBook: boolean;
    hasBooking: boolean;
}

/**
 * Wraps the favorites section with the company channel so a booking or cancellation by
 * anyone refreshes the availability of the starred seats without a full page reload.
 */
export default function FavoriteSeatsLive(props: Props) {
    const { currentCompany } = usePage<SharedProps>().props;
    const timer = useRef<number | null>(null);

    useEffect(() => {
        return () => {
            if (timer.current) {
                window.clearTimeout(timer.current);
            }
        };
    }, []);

    const scheduleReload = useCallback(() => {
        if (timer.current) {
            window.clearTimeout(timer.current);
        }

        timer.current = window.setTimeout(() => {
            router.reload({ only: ['favoriteSeats', 'myBookings'] });
        }, 1000);
    }, []);

    useCompanyChannel(currentCompany?.id ?? 0, {
        BookingCreated: scheduleReload,
        BookingCancelled: scheduleReload,
    });

    return <FavoriteSeatsSection {...props} />;
}
