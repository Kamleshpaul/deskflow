import { Head, Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import {
    AppWindow,
    Armchair,
    CalendarDays,
    Check,
    ChevronLeft,
    ChevronRight,
    Info,
    Loader2,
    MapPin,
    Monitor,
    PersonStanding,
    Plug,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import FloorCanvas from '@/components/floor/FloorCanvas';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { SEAT_TONES } from '@/lib/seat-colors';
import type { SharedProps } from '@/types/auth';
import type { Seat, SeatKind, SeatStatus } from '@/types/floor';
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

const LEGEND: Array<{ status: Exclude<SeatStatus, 'selected'>; label: string }> = [
    { status: 'free', label: 'Free' },
    { status: 'taken', label: 'Taken' },
    { status: 'mine', label: 'Mine' },
    { status: 'inactive', label: 'Inactive' },
];

const KIND_LABELS: Record<SeatKind, string> = {
    desk: 'Desk',
    standing: 'Standing desk',
    room: 'Room',
};

const AMENITY_ICONS: Record<string, typeof Monitor> = {
    monitor: Monitor,
    dock: Plug,
    standing: PersonStanding,
    window: AppWindow,
};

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

    const counts: Record<Exclude<SeatStatus, 'selected'>, number> = { free: 0, taken: 0, mine: 0, inactive: 0 };
    for (const seat of seats) {
        counts[statusFor(seat) as Exclude<SeatStatus, 'selected'>] += 1;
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

        const seat = pendingSeat;
        setProcessing(true);
        router.post(
            '/bookings',
            { seat_id: Number(seat.id), date },
            {
                preserveScroll: true,
                onSuccess: () => {
                    toast.success(`Seat ${seat.label} booked for ${format(selectedDate, 'EEE d MMM')}.`, {
                        description: `${floor.name} · ${building.name}`,
                    });
                    setPendingSeat(null);
                },
                onError: () => toast.error('That seat could not be booked. Pick another one.'),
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
            ? 'bg-success'
            : connection === 'failed' || connection === 'disconnected'
              ? 'bg-destructive'
              : 'animate-pulse bg-warning';

    return (
        <AppLayout>
            <Head title={`${floor.name} · Seat map`} />
            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                            <Link
                                href={`/book?date=${date}`}
                                className="inline-flex items-center gap-1 hover:underline"
                            >
                                <ChevronLeft className="size-3.5" /> Book a seat
                            </Link>
                            <span>/</span>
                            <span>{location.name}</span>
                            <span>/</span>
                            <span>{building.name}</span>
                        </div>
                        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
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
                                aria-label="Previous day"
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
                                aria-label="Next day"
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
                    <Alert variant="info">
                        <Info />
                        <AlertTitle>
                            You already have {myBooking.seatLabel} on {myBooking.floorName}
                        </AlertTitle>
                        <AlertDescription>
                            Booked for {format(selectedDate, 'EEEE d MMMM')}. One seat per person per day.
                        </AlertDescription>
                        {myBooking.floorId !== floor.id && (
                            <AlertAction>
                                <Button asChild variant="outline" size="sm">
                                    <Link href={`/floors/${myBooking.floorId}?date=${date}`}>Open that floor</Link>
                                </Button>
                            </AlertAction>
                        )}
                    </Alert>
                )}

                {!canBook && (
                    <Alert variant="warning">
                        <Info />
                        <AlertTitle>This day can't be booked</AlertTitle>
                        <AlertDescription>
                            The company's booking rules close this day, but you can still browse the map.
                        </AlertDescription>
                    </Alert>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    {LEGEND.map((item) => (
                        <span key={item.status} className="flex items-center gap-1.5">
                            <span
                                className="inline-block size-3 rounded border"
                                style={{
                                    backgroundColor: SEAT_TONES[item.status].fill,
                                    borderColor: SEAT_TONES[item.status].stroke,
                                }}
                            />
                            {item.label}{' '}
                            <span className="font-medium tabular-nums text-foreground">{counts[item.status]}</span>
                        </span>
                    ))}
                    <Badge variant="outline" className="ml-auto hidden sm:inline-flex">
                        Tap a free seat to book it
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

            <Dialog
                open={pendingSeat !== null}
                onOpenChange={(open) => {
                    if (!open && !processing) setPendingSeat(null);
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center gap-2">
                            Book seat {pendingSeat?.label}
                            {pendingSeat && <Badge variant="secondary">{KIND_LABELS[pendingSeat.kind]}</Badge>}
                        </DialogTitle>
                        <DialogDescription>
                            {format(selectedDate, 'EEE d MMM yyyy')} on {floor.name}. The seat is yours for the whole
                            day.
                        </DialogDescription>
                    </DialogHeader>

                    {pendingSeat && (
                        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                            <p className="flex items-center gap-2">
                                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                                {location.name} / {building.name} / {floor.name}
                            </p>
                            <p className="flex items-center gap-2">
                                <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                                {format(selectedDate, 'EEEE d MMMM yyyy')}
                            </p>
                            <p className="flex items-center gap-2">
                                <Armchair className="size-4 shrink-0 text-muted-foreground" />
                                Seat {pendingSeat.label} · {KIND_LABELS[pendingSeat.kind]}
                            </p>
                            {pendingSeat.amenities.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="mr-1 text-muted-foreground">Amenities</span>
                                    {pendingSeat.amenities.map((amenity) => {
                                        const Icon = AMENITY_ICONS[amenity] ?? Check;
                                        return (
                                            <span
                                                key={amenity}
                                                className="flex items-center gap-1 rounded-md bg-background px-1.5 py-0.5 text-xs capitalize ring-1 ring-foreground/10"
                                            >
                                                <Icon className="size-3.5" />
                                                {amenity}
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline" disabled={processing}>
                                Not now
                            </Button>
                        </DialogClose>
                        <Button onClick={confirmBooking} disabled={processing}>
                            {processing ? (
                                <>
                                    <Loader2 className="animate-spin" /> Booking…
                                </>
                            ) : (
                                'Confirm booking'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
