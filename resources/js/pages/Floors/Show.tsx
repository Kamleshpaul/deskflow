import { Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import FloorCanvas from '@/components/floor/FloorCanvas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';
import type { Seat, SeatStatus } from '@/types/floor';
import type { BookingRules } from '@/types/models';

interface BookingInfo {
    bookingId: number;
    userId: number;
    userName: string;
}

interface MyBooking {
    id: number;
    seatId: number;
    seatLabel: string;
    floorId: number;
    floorName: string;
}

interface Props {
    location: { id: number; name: string };
    building: { id: number; name: string };
    floor: {
        id: number;
        name: string;
        level: number;
        planUrl: string | null;
        planWidth: number;
        planHeight: number;
    };
    date: string;
    today: string;
    canBook: boolean;
    rules: BookingRules;
    prevDate: string;
    nextDate: string;
    currentUserId: number;
    seats: Seat[];
    bookings: Record<string, BookingInfo>;
    myBooking: MyBooking | null;
}

const LEGEND: Array<{ status: SeatStatus; label: string; className: string }> = [
    { status: 'free', label: 'Free', className: 'bg-emerald-100 border-emerald-600' },
    { status: 'taken', label: 'Taken', className: 'bg-rose-100 border-rose-600' },
    { status: 'mine', label: 'Mine', className: 'bg-blue-100 border-blue-600' },
    { status: 'inactive', label: 'Inactive', className: 'bg-slate-200 border-slate-400' },
];

export default function FloorShow({
    location,
    building,
    floor,
    date,
    today,
    canBook,
    rules,
    prevDate,
    nextDate,
    currentUserId,
    seats,
    bookings,
    myBooking,
}: Props) {
    const { currentCompany, auth } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;

    const [localBookings, setLocalBookings] = useState(bookings);
    const [pendingSeat, setPendingSeat] = useState<Seat | null>(null);
    const [processing, setProcessing] = useState(false);
    const reloadTimer = useRef<number | null>(null);
    const connection = useConnectionStatus();

    useEffect(() => {
        setLocalBookings(bookings);
    }, [bookings]);

    useEffect(() => {
        return () => {
            if (reloadTimer.current) {
                window.clearTimeout(reloadTimer.current);
            }
        };
    }, []);

    const scheduleReload = useCallback(() => {
        if (reloadTimer.current) {
            window.clearTimeout(reloadTimer.current);
        }

        reloadTimer.current = window.setTimeout(() => {
            router.reload({ only: ['seats', 'bookings', 'myBooking'] });
        }, 1000);
    }, []);

    useCompanyChannel(companyId, {
        BookingCreated: (event) => {
            if (event.floor_id !== floor.id || event.date !== date) {
                return;
            }

            setLocalBookings((current) => ({
                ...current,
                [String(event.seat_id)]: {
                    bookingId: event.booking_id,
                    userId: event.user_name === auth.user?.name ? currentUserId : -1,
                    userName: event.user_name,
                },
            }));
            scheduleReload();
        },
        BookingCancelled: (event) => {
            if (event.floor_id !== floor.id || event.date !== date) {
                return;
            }

            setLocalBookings((current) => {
                const next = { ...current };
                const existing = next[String(event.seat_id)];

                if (!existing || existing.bookingId === event.booking_id) {
                    delete next[String(event.seat_id)];
                }

                return next;
            });
            scheduleReload();
        },
        SeatLayoutUpdated: (event) => {
            if (event.floor_id === floor.id) {
                scheduleReload();
            }
        },
    });

    function statusFor(seat: Seat): SeatStatus {
        if (!seat.is_active) {
            return 'inactive';
        }

        const booking = localBookings[String(seat.id)];
        if (!booking) {
            return 'free';
        }

        return booking.userId === currentUserId ? 'mine' : 'taken';
    }

    function bookedByFor(seat: Seat): string | undefined {
        return localBookings[String(seat.id)]?.userName;
    }

    function handleSeatClick(seat: Seat) {
        if (!canBook) {
            toast.error(`Bookings are not open for ${format(parseISO(date), 'EEE d MMM')}.`);
            return;
        }

        if (myBooking) {
            toast.info(`${myBooking.seatLabel} on ${myBooking.floorName} is already yours for this day.`);
            return;
        }

        setPendingSeat(seat);
    }

    function confirmBooking() {
        if (!pendingSeat) {
            return;
        }

        setProcessing(true);
        router.post(
            '/bookings',
            { seat_id: Number(pendingSeat.id), date },
            {
                preserveScroll: true,
                onSuccess: () => setPendingSeat(null),
                onFinish: () => setProcessing(false),
            },
        );
    }

    const selectedDate = parseISO(date);
    const todayDate = parseISO(today);
    const prevDisabled = !rules.allowPast && differenceInCalendarDays(selectedDate, todayDate) <= 0;
    const nextDisabled = differenceInCalendarDays(selectedDate, todayDate) >= rules.maxDaysAhead;

    const connectionClass =
        connection === 'connected'
            ? 'bg-emerald-500'
            : connection === 'failed' || connection === 'disconnected'
              ? 'bg-rose-500'
              : 'animate-pulse bg-amber-500';

    return (
        <AppLayout>
            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                            <Link
                                href={`/book?date=${date}`}
                                className="inline-flex items-center gap-1 hover:underline"
                            >
                                <ArrowLeft className="size-3.5" /> Book a seat
                            </Link>
                            <span>/</span>
                            <span>{location.name}</span>
                            <span>/</span>
                            <span>{building.name}</span>
                        </div>
                        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                            {floor.name}
                            <span className="text-base font-normal text-muted-foreground">
                                · {format(selectedDate, 'EEEE d MMMM')}
                            </span>
                        </h1>
                    </div>
                    <div className="flex items-center gap-2">
                        <span
                            className={`inline-block size-2 rounded-full ${connectionClass}`}
                            title={`Realtime: ${connection}`}
                        />
                        <div className="flex items-center gap-1 rounded-lg border p-1">
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                disabled={prevDisabled}
                                onClick={() =>
                                    router.get(
                                        `/floors/${floor.id}`,
                                        { date: prevDate },
                                        { preserveState: true, preserveScroll: true },
                                    )
                                }
                            >
                                <ChevronLeft />
                            </Button>
                            <span className="flex items-center gap-1.5 px-2 text-sm font-medium">
                                <CalendarDays className="size-3.5" />
                                {format(selectedDate, 'EEE d MMM')}
                            </span>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                disabled={nextDisabled}
                                onClick={() =>
                                    router.get(
                                        `/floors/${floor.id}`,
                                        { date: nextDate },
                                        { preserveState: true, preserveScroll: true },
                                    )
                                }
                            >
                                <ChevronRight />
                            </Button>
                        </div>
                    </div>
                </div>

                {myBooking && (
                    <Card className="border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/20">
                        <CardContent className="flex flex-wrap items-center gap-2 pt-6 text-sm">
                            <Info className="size-4 text-blue-600" />
                            You already have <strong>{myBooking.seatLabel}</strong> on {myBooking.floorName} for this
                            day.
                            {myBooking.floorId !== floor.id && (
                                <Button asChild variant="link" size="sm">
                                    <Link href={`/floors/${myBooking.floorId}?date=${date}`}>Open that floor</Link>
                                </Button>
                            )}
                        </CardContent>
                    </Card>
                )}

                {!canBook && (
                    <Card className="border-amber-300 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20">
                        <CardContent className="flex items-center gap-2 pt-6 text-sm">
                            <Info className="size-4 text-amber-600" />
                            This day can't be booked under the company's rules, but you can still browse the map.
                        </CardContent>
                    </Card>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {LEGEND.map((item) => (
                        <span key={item.status} className="flex items-center gap-1.5">
                            <span className={`inline-block size-3 rounded border ${item.className}`} />
                            {item.label}
                        </span>
                    ))}
                    <Badge variant="outline" className="ml-auto">
                        Click a free seat to book it
                    </Badge>
                </div>

                <FloorCanvas
                    mode="view"
                    seats={seats}
                    statusFor={statusFor}
                    bookedByFor={bookedByFor}
                    onSeatClick={handleSeatClick}
                    planUrl={floor.planUrl ?? undefined}
                    planName={`${floor.name} floor plan`}
                    planWidth={floor.planWidth}
                    planHeight={floor.planHeight}
                    cursor={canBook ? 'pointer' : 'default'}
                />
            </div>

            <Dialog open={pendingSeat !== null} onOpenChange={(open) => !open && setPendingSeat(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Book {pendingSeat?.label}?</DialogTitle>
                        <DialogDescription>
                            {format(selectedDate, 'EEE d MMM yyyy')} on {floor.name}. The seat is yours for the whole
                            day.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline">Not now</Button>
                        </DialogClose>
                        <Button onClick={confirmBooking} disabled={processing}>
                            {processing ? 'Booking…' : 'Confirm booking'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
