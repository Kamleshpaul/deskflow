import { Head, Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { addDays, differenceInCalendarDays, format, min, parseISO } from 'date-fns';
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
    Repeat,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import FloorCanvas from '@/components/floor/FloorCanvas';
import FavoriteStarButton from '@/components/favorites/FavoriteStarButton';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import AppLayout from '@/layouts/AppLayout';
import { BOOKING_SLOTS, SLOT_LABELS, repeatDates, slotConflicts, weekdayBit } from '@/lib/booking';
import { SEAT_TONES } from '@/lib/seat-colors';
import type { SharedProps } from '@/types/auth';
import type { Seat, SeatKind, SeatStatus } from '@/types/floor';
import type { BookingRules, BookingSlot } from '@/types/models';

interface BookingEntry {
    bookingId: number;
    userId: number;
    userName: string;
    slot: BookingSlot;
}

interface BookingInfo extends BookingEntry {
    entries: BookingEntry[];
}

interface MyBooking {
    id: number;
    seatId: number;
    seatLabel: string;
    floorId: number;
    floorName: string;
    slot: BookingSlot;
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
    slot: BookingSlot;
    today: string;
    canBook: boolean;
    rules: BookingRules;
    prevDate: string;
    nextDate: string;
    currentUserId: number;
    favoriteSeatIds: number[];
    seats: Seat[];
    bookings: Record<string, BookingInfo>;
    myBookings: MyBooking[];
}

const LEGEND: Array<{ status: Exclude<SeatStatus, 'selected'>; label: string }> = [
    { status: 'free', label: 'Free' },
    { status: 'taken', label: 'Taken' },
    { status: 'partial', label: 'Partly booked' },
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

/** Monday-first bit for each checkbox, matching the company's weekday mask. */
const WEEKDAY_BITS = [1, 2, 4, 8, 16, 32, 64] as const;
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export default function FloorShow({
    location,
    building,
    floor,
    date,
    slot,
    today,
    canBook,
    rules,
    prevDate,
    nextDate,
    currentUserId,
    favoriteSeatIds,
    seats,
    bookings,
    myBookings,
}: Props) {
    const { currentCompany, auth } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;

    const [localBookings, setLocalBookings] = useState(bookings);
    const [favorites, setFavorites] = useState<number[]>(favoriteSeatIds);
    const [pendingSeat, setPendingSeat] = useState<Seat | null>(null);
    const [dialogSlot, setDialogSlot] = useState<BookingSlot>(slot);
    const [repeatWeekly, setRepeatWeekly] = useState(false);
    const [repeatMask, setRepeatMask] = useState(0);
    const [repeatEndsOn, setRepeatEndsOn] = useState('');
    const [processing, setProcessing] = useState(false);
    const reloadTimer = useRef<number | null>(null);
    const connection = useConnectionStatus();

    useEffect(() => {
        setLocalBookings(bookings);
    }, [bookings]);

    useEffect(() => {
        setFavorites(favoriteSeatIds);
    }, [favoriteSeatIds]);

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
            router.reload({ only: ['seats', 'bookings', 'myBooking', 'myBookings', 'favoriteSeatIds'] });
        }, 1000);
    }, []);

    useCompanyChannel(companyId, {
        BookingCreated: (event) => {
            if (event.floor_id !== floor.id || event.date !== date) {
                return;
            }

            setLocalBookings((current) => {
                const key = String(event.seat_id);
                const entry: BookingEntry = {
                    bookingId: event.booking_id,
                    userId: event.user_name === auth.user?.name ? currentUserId : -1,
                    userName: event.user_name,
                    slot: event.slot,
                };
                const entries = [
                    ...(current[key]?.entries ?? []).filter((item) => item.bookingId !== entry.bookingId),
                    entry,
                ].sort((a, b) => BOOKING_SLOTS.indexOf(a.slot) - BOOKING_SLOTS.indexOf(b.slot));

                return { ...current, [key]: { ...entry, entries } };
            });
            scheduleReload();
        },
        BookingCancelled: (event) => {
            if (event.floor_id !== floor.id || event.date !== date) {
                return;
            }

            setLocalBookings((current) => {
                const next = { ...current };
                const key = String(event.seat_id);
                const existing = next[key];

                if (existing) {
                    const entries = existing.entries.filter((item) => item.bookingId !== event.booking_id);

                    if (entries.length === 0) {
                        delete next[key];
                    } else {
                        next[key] = { ...entries[0], entries };
                    }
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

    function entriesFor(seat: Seat): BookingEntry[] {
        return localBookings[String(seat.id)]?.entries ?? [];
    }

    function statusFor(seat: Seat): SeatStatus {
        if (!seat.is_active) {
            return 'inactive';
        }

        const entries = entriesFor(seat);
        if (entries.length === 0) {
            return 'free';
        }

        const mine = (entry: BookingEntry) => entry.userId === currentUserId;

        // A full-day booking owns the seat whichever slot is selected.
        const fullDay = entries.filter((entry) => entry.slot === 'full_day');
        if (fullDay.length > 0) {
            return fullDay.some(mine) ? 'mine' : 'taken';
        }

        const hasMorning = entries.some((entry) => entry.slot === 'morning');
        const hasAfternoon = entries.some((entry) => entry.slot === 'afternoon');

        if (slot === 'full_day') {
            // Both halves taken fills the day; one half leaves the seat partly booked.
            return hasMorning && hasAfternoon ? (entries.some(mine) ? 'mine' : 'taken') : 'partial';
        }

        const sameHalf = entries.filter((entry) => entry.slot === slot);
        if (sameHalf.length > 0) {
            return sameHalf.some(mine) ? 'mine' : 'taken';
        }

        return 'partial';
    }

    function bookedByFor(seat: Seat): string | undefined {
        const entries = entriesFor(seat);
        if (entries.length === 0) {
            return undefined;
        }

        return entries.map((entry) => `${SLOT_LABELS[entry.slot]}: ${entry.userName}`).join(' · ');
    }

    const counts: Record<Exclude<SeatStatus, 'selected'>, number> = {
        free: 0,
        taken: 0,
        mine: 0,
        inactive: 0,
        partial: 0,
    };
    for (const seat of seats) {
        counts[statusFor(seat) as Exclude<SeatStatus, 'selected'>] += 1;
    }

    /** Slots this seat and this viewer can still take on the date. */
    function availableSlots(seat: Seat): BookingSlot[] {
        const seatSlots = entriesFor(seat).map((entry) => entry.slot);
        const mySlots = myBookings.map((booking) => booking.slot);

        return BOOKING_SLOTS.filter((option) => !slotConflicts(seatSlots, option) && !slotConflicts(mySlots, option));
    }

    function handleSeatClick(seat: Seat) {
        if (!canBook) {
            toast.error(`Bookings are not open for ${format(parseISO(date), 'EEE d MMM')}.`);
            return;
        }

        const options = availableSlots(seat);
        if (options.length === 0) {
            toast.info('You already have a booking that covers this day.');
            return;
        }

        setPendingSeat(seat);
        setDialogSlot(options.includes(slot) ? slot : options[0]);
        setRepeatWeekly(false);
        setRepeatMask(weekdayBit(selectedDate));
        setRepeatEndsOn(format(min([addDays(selectedDate, 28), maxEndDate]), 'yyyy-MM-dd'));
    }

    function confirmBooking() {
        if (!pendingSeat) {
            return;
        }

        const seat = pendingSeat;
        const repeating = repeatWeekly;
        setProcessing(true);
        router.post(
            '/bookings',
            {
                seat_id: Number(seat.id),
                date,
                slot: dialogSlot,
                repeat_weekly: repeating,
                weekdays_mask: repeating ? repeatMask : 0,
                ends_on: repeating ? repeatEndsOn : null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    if (!repeating) {
                        toast.success(`Seat ${seat.label} booked for ${format(selectedDate, 'EEE d MMM')}.`, {
                            description: `${floor.name} · ${building.name}`,
                        });
                    }
                    setPendingSeat(null);
                },
                onError: () => toast.error('That seat could not be booked. Pick another one.'),
                onFinish: () => setProcessing(false),
            },
        );
    }

    const selectedDate = parseISO(date);
    const todayDate = parseISO(today);
    const maxEndDate = addDays(todayDate, rules.maxDaysAhead);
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
                                        { date: prevDate, slot },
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
                                        { date: nextDate, slot },
                                        { preserveState: true, preserveScroll: true },
                                    )
                                }
                            >
                                <ChevronRight />
                            </Button>
                        </div>
                        {rules.halfDaySlots && (
                            <div className="flex items-center gap-1 rounded-lg border p-1">
                                {BOOKING_SLOTS.map((option) => (
                                    <Button
                                        key={option}
                                        variant={option === slot ? 'default' : 'ghost'}
                                        size="sm"
                                        onClick={() =>
                                            router.get(
                                                `/floors/${floor.id}`,
                                                { date, slot: option },
                                                { preserveState: true, preserveScroll: true },
                                            )
                                        }
                                    >
                                        {SLOT_LABELS[option]}
                                    </Button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {myBookings.length > 0 && (
                    <Alert variant="info">
                        <Info />
                        <AlertTitle>
                            You already have{' '}
                            {myBookings
                                .map(
                                    (booking) =>
                                        `${SLOT_LABELS[booking.slot]} on ${booking.seatLabel} (${booking.floorName})`,
                                )
                                .join(' and ')}
                        </AlertTitle>
                        <AlertDescription>
                            {format(selectedDate, 'EEEE d MMMM')}. A morning and an afternoon booking can share the day.
                        </AlertDescription>
                        {myBookings[0].floorId !== floor.id && (
                            <AlertAction>
                                <Button asChild variant="outline" size="sm">
                                    <Link href={`/floors/${myBookings[0].floorId}?date=${date}`}>Open that floor</Link>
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
                                    background: SEAT_TONES[item.status].fill,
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
                    seats={seats.map((seat) => ({ ...seat, is_favorite: favorites.includes(Number(seat.id)) }))}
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
                            {format(selectedDate, 'EEE d MMM yyyy')} on {floor.name}. The seat is yours for{' '}
                            {dialogSlot === 'full_day'
                                ? 'the whole day'
                                : `the ${SLOT_LABELS[dialogSlot].toLowerCase()}`}
                            .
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
                            <FavoriteStarButton
                                seatId={Number(pendingSeat.id)}
                                seatLabel={pendingSeat.label}
                                favorite={favorites.includes(Number(pendingSeat.id))}
                                onToggled={(next) =>
                                    setFavorites((current) =>
                                        next
                                            ? [...current, Number(pendingSeat.id)]
                                            : current.filter((id) => id !== Number(pendingSeat.id)),
                                    )
                                }
                                className="self-start"
                            />
                        </div>
                    )}

                    {pendingSeat && rules.halfDaySlots && (
                        <div className="flex flex-col gap-2">
                            <Label>Slot</Label>
                            <div className="flex items-center gap-1 rounded-lg border p-1">
                                {BOOKING_SLOTS.map((option) => (
                                    <Button
                                        key={option}
                                        type="button"
                                        size="sm"
                                        variant={dialogSlot === option ? 'default' : 'ghost'}
                                        disabled={!availableSlots(pendingSeat).includes(option)}
                                        onClick={() => setDialogSlot(option)}
                                    >
                                        {SLOT_LABELS[option]}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    {pendingSeat && (
                        <div className="flex flex-col gap-3 rounded-lg border p-3">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="repeat_weekly"
                                    checked={repeatWeekly}
                                    onCheckedChange={(checked) => setRepeatWeekly(checked === true)}
                                />
                                <Label htmlFor="repeat_weekly" className="flex items-center gap-1.5 font-normal">
                                    <Repeat className="size-3.5" /> Repeat weekly
                                </Label>
                            </div>
                            {repeatWeekly && (
                                <>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {WEEKDAY_BITS.map((bit, index) => {
                                            const allowed = (rules.allowedWeekdays & bit) !== 0;
                                            const active = (repeatMask & bit) !== 0;

                                            return (
                                                <Button
                                                    key={bit}
                                                    type="button"
                                                    size="sm"
                                                    variant={active ? 'default' : 'outline'}
                                                    disabled={!allowed}
                                                    title={allowed ? undefined : 'Not open for bookings'}
                                                    onClick={() => setRepeatMask((mask) => mask ^ bit)}
                                                >
                                                    {WEEKDAY_LABELS[index]}
                                                </Button>
                                            );
                                        })}
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="repeat_ends_on">Repeat until</Label>
                                        <Input
                                            id="repeat_ends_on"
                                            type="date"
                                            min={date}
                                            max={format(maxEndDate, 'yyyy-MM-dd')}
                                            value={repeatEndsOn}
                                            onChange={(event) => setRepeatEndsOn(event.target.value)}
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            {
                                                repeatDates(
                                                    selectedDate,
                                                    repeatEndsOn ? parseISO(repeatEndsOn) : selectedDate,
                                                    repeatMask,
                                                ).length
                                            }{' '}
                                            days will be booked. Days that are already taken are skipped.
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline" disabled={processing}>
                                Not now
                            </Button>
                        </DialogClose>
                        <Button
                            onClick={confirmBooking}
                            disabled={processing || (repeatWeekly && (repeatMask === 0 || !repeatEndsOn))}
                        >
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
