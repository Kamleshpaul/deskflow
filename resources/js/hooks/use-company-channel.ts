import { useEcho } from '@laravel/echo-react';
import { useCallback, useEffect, useRef } from 'react';

import type {
    BookingCancelledPayload,
    BookingCreatedPayload,
    CompanyChannelHandlers,
    DashboardStatsUpdatedPayload,
    SeatLayoutUpdatedPayload,
} from '@/types/realtime';

/**
 * Subscribe to the company's private channel and run the matching handler for each
 * realtime event. Handlers may change between renders without resubscribing.
 *
 * ```tsx
 * useCompanyChannel(company.id, {
 *     DashboardStatsUpdated: (stats) => setStats(stats),
 * });
 * ```
 */
export function useCompanyChannel(companyId: number, handlers: CompanyChannelHandlers) {
    const channel = `company.${companyId}`;
    const latest = useRef(handlers);

    useEffect(() => {
        latest.current = handlers;
    }, [handlers]);

    const onBookingCreated = useCallback((event: BookingCreatedPayload) => {
        latest.current.BookingCreated?.(event);
    }, []);
    const onBookingCancelled = useCallback((event: BookingCancelledPayload) => {
        latest.current.BookingCancelled?.(event);
    }, []);
    const onSeatLayoutUpdated = useCallback((event: SeatLayoutUpdatedPayload) => {
        latest.current.SeatLayoutUpdated?.(event);
    }, []);
    const onDashboardStatsUpdated = useCallback((event: DashboardStatsUpdatedPayload) => {
        latest.current.DashboardStatsUpdated?.(event);
    }, []);

    useEcho<BookingCreatedPayload>(channel, 'BookingCreated', onBookingCreated);
    useEcho<BookingCancelledPayload>(channel, 'BookingCancelled', onBookingCancelled);
    useEcho<SeatLayoutUpdatedPayload>(channel, 'SeatLayoutUpdated', onSeatLayoutUpdated);
    useEcho<DashboardStatsUpdatedPayload>(channel, 'DashboardStatsUpdated', onDashboardStatsUpdated);
}
