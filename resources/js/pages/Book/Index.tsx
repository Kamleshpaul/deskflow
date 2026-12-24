import { Head, Link, router } from '@inertiajs/react';
import { addDays, format, parseISO } from 'date-fns';
import {
    Armchair,
    Building2,
    CalendarCheck,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Layers,
    MapPin,
} from 'lucide-react';
import { useState } from 'react';

import PageHeader from '@/components/page-header';
import FavoriteSeatsLive from '@/components/favorites/FavoriteSeatsLive';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import AppLayout from '@/layouts/AppLayout';
import { isBookableDay, SLOT_LABELS } from '@/lib/booking';
import type { BookingRules, BookingSlot } from '@/types/models';
import type { FavoriteSeatSummary } from '@/types/favorites';

interface RoomSummary {
    id: number;
    name: string;
    level: number;
    /** Seat-days booked: a half-day booking counts as 0.5. */
    booked: number;
    total: number;
    /** Seats with no booking at all. */
    free: number;
    /** Seats with one half booked and the other still free. */
    partly: number;
}

/** Half days count as 0.5, so print "2.5" without a trailing ".0". */
function seatDays(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

interface BuildingSummary {
    id: number;
    name: string;
    address: string | null;
    rooms: RoomSummary[];
}

interface LocationSummary {
    id: number;
    name: string;
    address: string | null;
    timezone: string;
    buildings: BuildingSummary[];
}

interface MyBooking {
    id: number;
    seatId: number;
    seatLabel: string;
    roomId: number;
    roomName: string;
    buildingName: string;
    locationName: string;
    slot: BookingSlot;
}

interface Props {
    date: string;
    today: string;
    canBook: boolean;
    rules: BookingRules;
    locations: LocationSummary[];
    /** A full day, or a morning and an afternoon. */
    myBookings: MyBooking[];
    favoriteSeats: FavoriteSeatSummary[];
}

export default function BookIndex({ date, today, canBook, rules, locations, myBookings, favoriteSeats }: Props) {
    const selected = parseISO(date);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const isToday = date === today;

    function cancelBooking(myBooking: MyBooking) {
        router.delete(`/bookings/${myBooking.id}`, {
            preserveScroll: true,
            onStart: () => setCancelling(true),
            onFinish: () => setCancelling(false),
        });
    }

    function chooseDate(next: Date | undefined) {
        if (!next) {
            return;
        }

        setPickerOpen(false);
        router.get('/book', { date: format(next, 'yyyy-MM-dd') }, { preserveState: true, preserveScroll: true });
    }

    /** The nearest bookable day before or after the selected one, skipping closed days. */
    function stepDay(direction: -1 | 1): Date | null {
        const todayDate = parseISO(today);
        let day = selected;
        for (let i = 0; i < 14; i++) {
            day = addDays(day, direction);
            if (isBookableDay(day, rules, todayDate)) {
                return day;
            }
        }
        return null;
    }

    const prevDay = stepDay(-1);
    const nextDay = stepDay(1);

    const hasRooms = locations.some((location) => location.buildings.some((building) => building.rooms.length > 0));

    return (
        <AppLayout>
            <Head title="Book a seat" />
            <div className="flex flex-col gap-6">
                <PageHeader
                    title="Book a seat"
                    description="Pick a day, then a room to see which seats are free."
                    actions={
                        <div className="flex items-center gap-1">
                            <Button
                                variant="outline"
                                size="icon"
                                aria-label="Previous day"
                                disabled={!prevDay}
                                onClick={() => chooseDate(prevDay ?? undefined)}
                            >
                                <ChevronLeft />
                            </Button>
                            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className="justify-start gap-2">
                                        <CalendarDays />
                                        {format(selected, 'EEE d MMM yyyy')}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-auto p-0">
                                    <Calendar
                                        mode="single"
                                        selected={selected}
                                        defaultMonth={selected}
                                        onSelect={chooseDate}
                                        disabled={(day) => !isBookableDay(day, rules, parseISO(today))}
                                    />
                                </PopoverContent>
                            </Popover>
                            <Button
                                variant="outline"
                                size="icon"
                                aria-label="Next day"
                                disabled={!nextDay}
                                onClick={() => chooseDate(nextDay ?? undefined)}
                            >
                                <ChevronRight />
                            </Button>
                        </div>
                    }
                />

                <FavoriteSeatsLive
                    favorites={favoriteSeats}
                    date={date}
                    canBook={canBook}
                    hasBooking={myBookings.length > 0}
                />

                {myBookings.map((myBooking) => (
                    <Card key={myBooking.id} className="border-seat-mine/40 bg-seat-mine/5">
                        <CardContent className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <span className="flex size-10 items-center justify-center rounded-full bg-seat-mine text-seat-mine-foreground">
                                    <CalendarCheck className="size-5" />
                                </span>
                                <div>
                                    <p className="font-medium">
                                        {isToday
                                            ? "You're booked today"
                                            : `You're booked on ${format(selected, 'EEE d MMM')}`}
                                        : seat <span className="font-semibold">{myBooking.seatLabel}</span>
                                        <span className="ml-1.5 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                                            {SLOT_LABELS[myBooking.slot]}
                                        </span>
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                        {myBooking.locationName} · {myBooking.buildingName} · {myBooking.roomName}
                                    </p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <Button asChild variant="outline">
                                    <Link href={`/rooms/${myBooking.roomId}?date=${date}`}>View on map</Link>
                                </Button>
                                <Dialog>
                                    <DialogTrigger asChild>
                                        <Button variant="ghost" disabled={cancelling}>
                                            Cancel booking
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent>
                                        <DialogHeader>
                                            <DialogTitle>Cancel your booking?</DialogTitle>
                                            <DialogDescription>
                                                Seat {myBooking.seatLabel} in {myBooking.roomName} (
                                                {SLOT_LABELS[myBooking.slot].toLowerCase()}) will be freed for{' '}
                                                {format(selected, 'EEEE d MMMM')}.
                                            </DialogDescription>
                                        </DialogHeader>
                                        <DialogFooter>
                                            <DialogClose asChild>
                                                <Button variant="outline">Keep it</Button>
                                            </DialogClose>
                                            <DialogClose asChild>
                                                <Button variant="destructive" onClick={() => cancelBooking(myBooking)}>
                                                    Cancel booking
                                                </Button>
                                            </DialogClose>
                                        </DialogFooter>
                                    </DialogContent>
                                </Dialog>
                            </div>
                        </CardContent>
                    </Card>
                ))}

                {!canBook && (
                    <Card className="border-warning/35 bg-warning/10">
                        <CardContent className="pt-6 text-sm">
                            {format(selected, 'EEEE d MMMM')} can't be booked under this company's rules. Pick another
                            day with the date picker.
                        </CardContent>
                    </Card>
                )}

                {!hasRooms ? (
                    <Card>
                        <CardHeader>
                            <CardTitle>No seats to book yet</CardTitle>
                            <CardDescription>
                                An admin still needs to add rooms and seats before anyone can book.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                ) : (
                    locations.map((location) => (
                        <Card key={location.id}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <MapPin className="size-4" /> {location.name}
                                </CardTitle>
                                <CardDescription>
                                    {location.address ? `${location.address} · ` : ''}
                                    {location.timezone}
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-5">
                                {location.buildings.map((building) => (
                                    <div key={building.id} className="flex flex-col gap-2">
                                        <p className="flex items-center gap-1.5 text-sm font-medium">
                                            <Building2 className="size-4 text-muted-foreground" /> {building.name}
                                        </p>
                                        {building.rooms.length === 0 ? (
                                            <p className="text-sm text-muted-foreground">No rooms yet.</p>
                                        ) : (
                                            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                                {building.rooms.map((room) => {
                                                    const total = room.total;
                                                    const bookedPercent =
                                                        total === 0 ? 0 : Math.round((room.booked / total) * 100);
                                                    const freePercent = total === 0 ? 0 : 100 - bookedPercent;
                                                    const mine = myBookings.filter(
                                                        (booking) => booking.roomId === room.id,
                                                    );
                                                    return (
                                                        <Link
                                                            key={room.id}
                                                            href={`/rooms/${room.id}?date=${date}`}
                                                            className={`group flex flex-col gap-2 rounded-lg border p-3 transition hover:border-primary hover:bg-muted/40 ${
                                                                mine.length > 0
                                                                    ? 'border-seat-mine/60 bg-seat-mine/5'
                                                                    : ''
                                                            }`}
                                                        >
                                                            <span className="flex items-center justify-between gap-2">
                                                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                                                    <Layers className="size-4" /> {room.name}
                                                                </span>
                                                                <Badge
                                                                    variant={
                                                                        room.free > 0 || room.partly > 0
                                                                            ? 'secondary'
                                                                            : 'outline'
                                                                    }
                                                                >
                                                                    {room.free} free
                                                                </Badge>
                                                            </span>
                                                            <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                                                <span>
                                                                    Floor {room.level} · {seatDays(room.booked)} of{' '}
                                                                    {total} {rules.halfDaySlots ? 'seat-days' : 'seats'}{' '}
                                                                    booked
                                                                    {room.partly > 0 &&
                                                                        ` · ${room.partly} partly booked`}
                                                                </span>
                                                                {mine.length > 0 && (
                                                                    <span className="flex shrink-0 items-center gap-1 font-medium text-seat-mine">
                                                                        <Armchair className="size-3.5" /> Your seat{' '}
                                                                        {[
                                                                            ...new Set(
                                                                                mine.map(
                                                                                    (booking) => booking.seatLabel,
                                                                                ),
                                                                            ),
                                                                        ].join(', ')}
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <span
                                                                className="flex h-1.5 overflow-hidden rounded-full bg-muted"
                                                                role="img"
                                                                aria-label={`${seatDays(room.booked)} seat-days booked, ${room.free} seats free`}
                                                            >
                                                                <span
                                                                    className="h-full bg-seat-taken transition-all"
                                                                    style={{ width: `${bookedPercent}%` }}
                                                                />
                                                                <span
                                                                    className="h-full bg-seat-free transition-all"
                                                                    style={{ width: `${freePercent}%` }}
                                                                />
                                                            </span>
                                                        </Link>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                    ))
                )}
            </div>
        </AppLayout>
    );
}
