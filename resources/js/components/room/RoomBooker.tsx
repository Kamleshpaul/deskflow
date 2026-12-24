import { Link, router, usePage } from '@inertiajs/react';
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
    List,
    Loader2,
    Map as MapIcon,
    MapPin,
    Monitor,
    PersonStanding,
    Plug,
    Repeat,
    Star,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import DatePicker from '@/components/date-picker';
import CancelBookingButton from '@/components/bookings/CancelBookingButton';
import RoomCanvas from '@/components/room/RoomCanvas';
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
import { Label } from '@/components/ui/label';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import { BOOKING_SLOTS, SLOT_LABELS, repeatDates, slotConflicts, weekdayBit } from '@/lib/booking';
import { SEAT_TONES } from '@/lib/seat-colors';
import type { SharedProps } from '@/types/auth';
import { SEAT_KIND_LABELS } from '@/types/room';
import type { Seat, SeatStatus } from '@/types/room';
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
    roomId: number;
    roomName: string;
    slot: BookingSlot;
}

export interface RoomMapData {
    location: { id: number; name: string };
    building: { id: number; name: string };
    room: {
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

interface Props {
    map: RoomMapData;
    /** Shows another day or slot: the room page and the dashboard each keep their own URL. */
    onNavigate: (params: { date: string; slot: BookingSlot }) => void;
    /** The props to reload when a booking elsewhere changes this map. */
    reloadOnly: string[];
    /** The heading above the map (breadcrumbs, a room picker, ...). */
    title: ReactNode;
}

const LEGEND: Array<{ status: Exclude<SeatStatus, 'selected'>; label: string }> = [
    { status: 'free', label: 'Free' },
    { status: 'taken', label: 'Taken' },
    { status: 'partial', label: 'Partly booked' },
    { status: 'mine', label: 'Mine' },
    { status: 'inactive', label: 'Inactive' },
];

const STATUS_LABELS: Record<Exclude<SeatStatus, 'selected'>, string> = {
    free: 'Free',
    partial: 'Partly booked',
    mine: 'Your seat',
    taken: 'Taken',
    inactive: 'Inactive',
};

/** List order: what you can book first, then yours, then the rest. */
const STATUS_ORDER: Array<Exclude<SeatStatus, 'selected'>> = ['free', 'partial', 'mine', 'taken', 'inactive'];

const VIEW_KEY = 'deskflow.seatView';

const AMENITY_ICONS: Record<string, typeof Monitor> = {
    monitor: Monitor,
    dock: Plug,
    standing: PersonStanding,
    window: AppWindow,
};

/** Monday-first bit for each checkbox, matching the company's weekday mask. */
const WEEKDAY_BITS = [1, 2, 4, 8, 16, 32, 64] as const;
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/**
 * The booking map for one room and day: date and slot controls, the seat legend, the map, and the
 * dialogs to book a seat or see who holds it. Used by the room page and the dashboard.
 */
export default function RoomBooker({ map, onNavigate, reloadOnly, title }: Props) {
    const {
        location,
        building,
        room,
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
    } = map;
    const { currentCompany } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;

    const [localBookings, setLocalBookings] = useState(bookings);
    const [favorites, setFavorites] = useState<number[]>(favoriteSeatIds);
    const [pendingSeat, setPendingSeat] = useState<Seat | null>(null);
    /** Whether the pending seat replaces your booking that day instead of adding one. */
    const [moving, setMoving] = useState(false);
    const [detailsSeat, setDetailsSeat] = useState<Seat | null>(null);
    const [dialogSlot, setDialogSlot] = useState<BookingSlot>(slot);
    const [repeatWeekly, setRepeatWeekly] = useState(false);
    const [repeatMask, setRepeatMask] = useState(0);
    const [repeatEndsOn, setRepeatEndsOn] = useState('');
    const [processing, setProcessing] = useState(false);
    // Desks on a phone-sized map are a few pixels wide, so small screens start on the list.
    const [view, setView] = useState<'map' | 'list'>('map');

    useEffect(() => {
        const saved = window.localStorage.getItem(VIEW_KEY);
        if (saved === 'map' || saved === 'list') {
            setView(saved);
        } else if (window.matchMedia('(max-width: 639px)').matches) {
            setView('list');
        }
    }, []);

    function chooseView(next: 'map' | 'list') {
        setView(next);
        window.localStorage.setItem(VIEW_KEY, next);
    }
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
            router.reload({ only: reloadOnly });
        }, 1000);
    }, [reloadOnly]);

    useCompanyChannel(companyId, {
        BookingCreated: (event) => {
            if (event.room_id !== room.id || event.date !== date) {
                return;
            }

            setLocalBookings((current) => {
                const key = String(event.seat_id);
                const entry: BookingEntry = {
                    bookingId: event.booking_id,
                    userId: event.user_id,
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
            if (event.room_id !== room.id || event.date !== date) {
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
            if (event.room_id === room.id) {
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

    /** How much of the day a seat holds, independent of the slot currently selected. */
    function usageFor(seat: Seat): 'free' | 'partial' | 'full' {
        const entries = entriesFor(seat);
        if (entries.length === 0) {
            return 'free';
        }

        const hasFullDay = entries.some((entry) => entry.slot === 'full_day');
        const hasMorning = entries.some((entry) => entry.slot === 'morning');
        const hasAfternoon = entries.some((entry) => entry.slot === 'afternoon');

        return hasFullDay || (hasMorning && hasAfternoon) ? 'full' : 'partial';
    }

    const detailsEntries = detailsSeat ? entriesFor(detailsSeat) : [];
    const detailsFavorite = detailsSeat ? favorites.includes(Number(detailsSeat.id)) : false;
    const detailsCanStar = detailsSeat ? detailsSeat.is_active || detailsFavorite : false;
    const detailsUsage = detailsSeat ? usageFor(detailsSeat) : 'free';
    const detailsMine = detailsEntries.some((entry) => entry.userId === currentUserId);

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

    /** The slots this company books in: only full days while half days are off. */
    const companySlots: BookingSlot[] = rules.halfDaySlots ? BOOKING_SLOTS : ['full_day'];

    /** Slots this seat and this viewer can still take on the date. */
    function availableSlots(seat: Seat): BookingSlot[] {
        const seatSlots = entriesFor(seat).map((entry) => entry.slot);
        const mySlots = myBookings.map((booking) => booking.slot);

        return companySlots.filter((option) => !slotConflicts(seatSlots, option) && !slotConflicts(mySlots, option));
    }

    /**
     * Your booking that day which this seat could take over: you hold exactly one booking, it
     * is on another seat, and the seat is free (apart from you) for that booking's slot.
     */
    function movableBooking(seat: Seat): MyBooking | null {
        if (!canBook || !seat.is_active || myBookings.length !== 1) {
            return null;
        }

        const mine = myBookings[0];
        if (mine.seatId === Number(seat.id)) {
            return null;
        }

        const othersSlots = entriesFor(seat)
            .filter((entry) => entry.userId !== currentUserId)
            .map((entry) => entry.slot);

        return slotConflicts(othersSlots, movedSlot(mine)) ? null : mine;
    }

    /** The slot your booking keeps when it moves; an old half day becomes a full one once they are off. */
    function movedSlot(booking: MyBooking): BookingSlot {
        return rules.halfDaySlots ? booking.slot : 'full_day';
    }

    /**
     * What tapping a seat offers: the slots to book, your booking it could take over, and which of
     * the two comes first. With one half day booked both can be possible. Moving comes first,
     * unless you are looking at the half you haven't booked yet.
     */
    function offerFor(seat: Seat) {
        const options = canBook && seat.is_active ? availableSlots(seat) : [];
        const movable = movableBooking(seat);

        return { options, movable, moveFirst: movable !== null && !options.includes(slot) };
    }

    function handleSeatClick(seat: Seat) {
        // A seat you can still book, or move to, opens the booking dialog; everything else (taken,
        // yours, inactive, closed day) opens its details so it can still be starred or cancelled.
        const { options, movable, moveFirst } = offerFor(seat);

        if (options.length > 0 || movable) {
            setDetailsSeat(null);
            setPendingSeat(seat);
            setMoving(moveFirst);
            setDialogSlot(options.includes(slot) ? slot : (options[0] ?? 'full_day'));
            setRepeatWeekly(false);
            setRepeatMask(weekdayBit(selectedDate));
            setRepeatEndsOn(format(min([addDays(selectedDate, 28), maxEndDate]), 'yyyy-MM-dd'));
            return;
        }

        setPendingSeat(null);
        setDetailsSeat(seat);
    }

    /** Keeps the map, both dialogs and the server in step when a star flips. */
    function toggleFavorite(seatId: number, next: boolean) {
        setFavorites((current) => (next ? [...current, seatId] : current.filter((id) => id !== seatId)));
    }

    const pendingOffer = pendingSeat ? offerFor(pendingSeat) : null;
    const replacing = moving ? (pendingOffer?.movable ?? null) : null;
    const canChooseMove = pendingOffer !== null && pendingOffer.movable !== null && pendingOffer.options.length > 0;

    function confirmBooking() {
        if (!pendingSeat) {
            return;
        }

        const repeating = repeatWeekly && !replacing;
        setProcessing(true);
        // The server answers with a flash ("booked", "moved", or why not), shown as a toast by
        // the layout, so nothing is announced here: a redirect is not proof the seat was booked.
        router.post(
            '/bookings',
            {
                seat_id: Number(pendingSeat.id),
                date,
                slot: replacing ? movedSlot(replacing) : dialogSlot,
                repeat_weekly: repeating,
                weekdays_mask: repeating ? repeatMask : 0,
                ends_on: repeating ? repeatEndsOn : null,
                replaces: replacing?.id ?? null,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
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
        <>
            <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    {title}
                    <div className="flex flex-wrap items-center gap-2">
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
                                onClick={() => onNavigate({ date: prevDate, slot })}
                            >
                                <ChevronLeft />
                            </Button>
                            <span className="flex items-center gap-1.5 px-2 text-sm font-medium whitespace-nowrap">
                                <CalendarDays className="size-3.5" />
                                {format(selectedDate, 'EEE d MMM')}
                            </span>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Next day"
                                disabled={nextDisabled}
                                onClick={() => onNavigate({ date: nextDate, slot })}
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
                                        onClick={() => onNavigate({ date, slot: option })}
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
                        <Check />
                        <AlertTitle>
                            You&apos;re booked on {format(selectedDate, 'EEEE d MMMM')}:{' '}
                            {myBookings
                                .map(
                                    (booking) =>
                                        `${booking.seatLabel} · ${SLOT_LABELS[booking.slot]}${
                                            booking.roomId !== room.id ? ` (${booking.roomName})` : ''
                                        }`,
                                )
                                .join(' and ')}
                        </AlertTitle>
                        <AlertDescription>
                            {canBook && myBookings.length === 1
                                ? rules.halfDaySlots && myBookings[0].slot !== 'full_day'
                                    ? 'Tap a free seat to move your booking there, or to book the other half of the day.'
                                    : 'Tap any free seat to move your booking there.'
                                : 'Your seat is highlighted in blue in its room.'}
                        </AlertDescription>
                        <AlertAction className="flex flex-wrap gap-1">
                            {myBookings[0].roomId !== room.id && (
                                <Button asChild variant="outline" size="sm">
                                    <Link href={`/rooms/${myBookings[0].roomId}?date=${date}`}>Open that room</Link>
                                </Button>
                            )}
                            {myBookings.length === 1 && (
                                <CancelBookingButton
                                    bookingId={myBookings[0].id}
                                    seatLabel={myBookings[0].seatLabel}
                                    date={format(selectedDate, 'EEE d MMM')}
                                    label="Cancel booking"
                                />
                            )}
                        </AlertAction>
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
                    <div className="ml-auto flex items-center gap-2">
                        {canBook && myBookings.length < 2 && (
                            <Badge variant="outline" className="hidden lg:inline-flex">
                                {myBookings.length === 1
                                    ? 'Tap a free seat to move there'
                                    : 'Tap a free seat to book it'}
                            </Badge>
                        )}
                        <div
                            className="flex items-center gap-0.5 rounded-lg border p-0.5"
                            role="group"
                            aria-label="Seat view"
                        >
                            <Button
                                variant={view === 'map' ? 'secondary' : 'ghost'}
                                size="sm"
                                aria-pressed={view === 'map'}
                                onClick={() => chooseView('map')}
                            >
                                <MapIcon /> Map
                            </Button>
                            <Button
                                variant={view === 'list' ? 'secondary' : 'ghost'}
                                size="sm"
                                aria-pressed={view === 'list'}
                                onClick={() => chooseView('list')}
                            >
                                <List /> List
                            </Button>
                        </div>
                    </div>
                </div>

                {view === 'map' ? (
                    <RoomCanvas
                        mode="view"
                        seats={seats.map((seat) => ({ ...seat, is_favorite: favorites.includes(Number(seat.id)) }))}
                        statusFor={statusFor}
                        bookedByFor={bookedByFor}
                        onSeatClick={handleSeatClick}
                        planUrl={room.planUrl ?? undefined}
                        planName={`${room.name} plan`}
                        planWidth={room.planWidth}
                        planHeight={room.planHeight}
                        cursor="pointer"
                    />
                ) : (
                    <ul className="flex flex-col gap-1.5" aria-label={`Seats on ${room.name}`}>
                        {[...seats]
                            .sort(
                                (a, b) =>
                                    STATUS_ORDER.indexOf(statusFor(a) as Exclude<SeatStatus, 'selected'>) -
                                        STATUS_ORDER.indexOf(statusFor(b) as Exclude<SeatStatus, 'selected'>) ||
                                    a.label.localeCompare(b.label, undefined, { numeric: true }),
                            )
                            .map((seat) => {
                                const status = statusFor(seat) as Exclude<SeatStatus, 'selected'>;
                                const who = bookedByFor(seat);
                                const starred = favorites.includes(Number(seat.id));
                                const offer = offerFor(seat);
                                return (
                                    <li key={seat.id}>
                                        <button
                                            type="button"
                                            onClick={() => handleSeatClick(seat)}
                                            className="flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                        >
                                            <span
                                                aria-hidden
                                                className="inline-block size-3.5 shrink-0 rounded border"
                                                style={{
                                                    background: SEAT_TONES[status].fill,
                                                    borderColor: SEAT_TONES[status].stroke,
                                                }}
                                            />
                                            <span className="flex min-w-0 flex-1 flex-col">
                                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                                    {seat.label}
                                                    {starred && (
                                                        <Star
                                                            className="size-3.5 fill-amber-400 text-amber-400"
                                                            aria-label="Favorite"
                                                        />
                                                    )}
                                                    <span className="font-normal text-muted-foreground">
                                                        · {SEAT_KIND_LABELS[seat.kind]}
                                                    </span>
                                                </span>
                                                {(who || seat.amenities.length > 0) && (
                                                    <span className="truncate text-xs text-muted-foreground">
                                                        {status === 'taken' || status === 'partial'
                                                            ? who
                                                            : seat.amenities
                                                                  .map((a) => a.charAt(0).toUpperCase() + a.slice(1))
                                                                  .join(' · ')}
                                                    </span>
                                                )}
                                            </span>
                                            <Badge
                                                variant={status === 'free' ? 'default' : 'outline'}
                                                className="shrink-0"
                                            >
                                                {status === 'free' && offer.moveFirst
                                                    ? 'Move here'
                                                    : status === 'free' && offer.options.length > 0
                                                      ? 'Book'
                                                      : STATUS_LABELS[status]}
                                            </Badge>
                                        </button>
                                    </li>
                                );
                            })}
                    </ul>
                )}
            </div>

            <Dialog
                open={pendingSeat !== null}
                onOpenChange={(open) => {
                    if (!open && !processing) {
                        setPendingSeat(null);
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center gap-2">
                            {replacing ? 'Move to seat' : 'Book seat'} {pendingSeat?.label}
                            {pendingSeat && <Badge variant="secondary">{SEAT_KIND_LABELS[pendingSeat.kind]}</Badge>}
                        </DialogTitle>
                        <DialogDescription>
                            {replacing ? (
                                <>
                                    {format(selectedDate, 'EEE d MMM yyyy')}. Your{' '}
                                    {SLOT_LABELS[replacing.slot].toLowerCase()} booking on {replacing.seatLabel}
                                    {replacing.roomId !== room.id ? ` (${replacing.roomName})` : ''} moves here
                                    {movedSlot(replacing) !== replacing.slot ? ' as a full day' : ''}, and{' '}
                                    {replacing.seatLabel} becomes free for someone else.
                                </>
                            ) : (
                                <>
                                    {format(selectedDate, 'EEE d MMM yyyy')} in {room.name}. The seat is yours for{' '}
                                    {dialogSlot === 'full_day'
                                        ? 'the whole day'
                                        : `the ${SLOT_LABELS[dialogSlot].toLowerCase()}`}
                                    .
                                </>
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    {pendingSeat && (
                        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                            <p className="flex items-center gap-2">
                                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                                {location.name} / {building.name} / {room.name}
                            </p>
                            <p className="flex items-center gap-2">
                                <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                                {format(selectedDate, 'EEEE d MMMM yyyy')}
                            </p>
                            <p className="flex items-center gap-2">
                                <Armchair className="size-4 shrink-0 text-muted-foreground" />
                                Seat {pendingSeat.label} · {SEAT_KIND_LABELS[pendingSeat.kind]}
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
                                onToggled={(next) => toggleFavorite(Number(pendingSeat.id), next)}
                                className="self-start"
                            />
                        </div>
                    )}

                    {canChooseMove && pendingOffer.movable && (
                        <div className="flex flex-col gap-2">
                            <Label>What would you like to do?</Label>
                            <div className="grid grid-cols-2 gap-1 rounded-lg border p-1">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={moving ? 'default' : 'ghost'}
                                    aria-pressed={moving}
                                    onClick={() => setMoving(true)}
                                >
                                    Move my {SLOT_LABELS[pendingOffer.movable.slot].toLowerCase()}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={moving ? 'ghost' : 'default'}
                                    aria-pressed={!moving}
                                    onClick={() => setMoving(false)}
                                >
                                    Also book the {SLOT_LABELS[pendingOffer.options[0]].toLowerCase()}
                                </Button>
                            </div>
                        </div>
                    )}

                    {pendingSeat && rules.halfDaySlots && !replacing && !canChooseMove && (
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

                    {pendingSeat && !replacing && (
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
                                        <DatePicker
                                            id="repeat_ends_on"
                                            min={date}
                                            max={format(maxEndDate, 'yyyy-MM-dd')}
                                            value={repeatEndsOn}
                                            onChange={setRepeatEndsOn}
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
                            disabled={processing || (!replacing && repeatWeekly && (repeatMask === 0 || !repeatEndsOn))}
                        >
                            {processing ? (
                                <>
                                    <Loader2 className="animate-spin" /> {replacing ? 'Moving…' : 'Booking…'}
                                </>
                            ) : replacing ? (
                                'Move here'
                            ) : (
                                'Confirm booking'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={detailsSeat !== null}
                onOpenChange={(open) => {
                    if (!open) setDetailsSeat(null);
                }}
            >
                <DialogContent>
                    {detailsSeat && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="flex flex-wrap items-center gap-2">
                                    Seat {detailsSeat.label}
                                    <Badge variant="secondary">{SEAT_KIND_LABELS[detailsSeat.kind]}</Badge>
                                    <Badge variant="outline">
                                        {!detailsSeat.is_active
                                            ? 'Inactive'
                                            : detailsMine
                                              ? 'Your seat'
                                              : detailsUsage === 'full'
                                                ? 'Fully booked'
                                                : detailsUsage === 'partial'
                                                  ? 'Partly booked'
                                                  : 'Free all day'}
                                    </Badge>
                                </DialogTitle>
                                <DialogDescription>
                                    {format(selectedDate, 'EEE d MMM yyyy')} in {room.name}.
                                </DialogDescription>
                            </DialogHeader>

                            <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
                                <p className="flex items-center gap-2">
                                    <MapPin className="size-4 shrink-0 text-muted-foreground" />
                                    {location.name} / {building.name} / {room.name}
                                </p>
                                <p className="flex items-center gap-2">
                                    <Armchair className="size-4 shrink-0 text-muted-foreground" />
                                    Seat {detailsSeat.label} · {SEAT_KIND_LABELS[detailsSeat.kind]}
                                </p>
                                {detailsSeat.amenities.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="mr-1 text-muted-foreground">Amenities</span>
                                        {detailsSeat.amenities.map((amenity) => {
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

                            <div className="flex flex-col gap-1.5">
                                <p className="text-xs font-medium text-muted-foreground">
                                    {detailsEntries.length > 0
                                        ? 'Booked slots'
                                        : 'Nobody has booked this seat on this day.'}
                                </p>
                                {detailsEntries.map((entry) => (
                                    <div
                                        key={entry.bookingId}
                                        className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5 text-sm"
                                    >
                                        <span className="flex items-center gap-2">
                                            <span
                                                aria-hidden
                                                className="inline-block size-2 rounded-full"
                                                style={{
                                                    background:
                                                        entry.userId === currentUserId
                                                            ? SEAT_TONES.mine.fill
                                                            : SEAT_TONES.taken.fill,
                                                }}
                                            />
                                            {SLOT_LABELS[entry.slot]}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <span
                                                className={
                                                    entry.userId === currentUserId
                                                        ? 'font-medium text-seat-mine'
                                                        : 'text-muted-foreground'
                                                }
                                            >
                                                {entry.userId === currentUserId ? 'You' : entry.userName}
                                            </span>
                                            {entry.userId === currentUserId && (
                                                <CancelBookingButton
                                                    bookingId={entry.bookingId}
                                                    seatLabel={detailsSeat.label}
                                                    date={format(selectedDate, 'EEE d MMM')}
                                                    onCancelled={() => setDetailsSeat(null)}
                                                />
                                            )}
                                        </span>
                                    </div>
                                ))}
                            </div>

                            {detailsCanStar ? (
                                <FavoriteStarButton
                                    seatId={Number(detailsSeat.id)}
                                    seatLabel={detailsSeat.label}
                                    favorite={detailsFavorite}
                                    onToggled={(next) => toggleFavorite(Number(detailsSeat.id), next)}
                                    className="self-start"
                                />
                            ) : (
                                <p className="text-xs text-muted-foreground">
                                    Inactive seats can&apos;t be added to favorites.
                                </p>
                            )}

                            <DialogFooter>
                                <DialogClose asChild>
                                    <Button variant="outline">Close</Button>
                                </DialogClose>
                            </DialogFooter>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
