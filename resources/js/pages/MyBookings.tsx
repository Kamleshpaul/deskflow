import { Head, Link } from '@inertiajs/react';
import { format, parseISO, startOfWeek } from 'date-fns';
import { CalendarDays, CalendarPlus, CalendarX2, History, Repeat } from 'lucide-react';

import CancelBookingButton from '@/components/bookings/CancelBookingButton';
import CancelSeriesButton from '@/components/bookings/CancelSeriesButton';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import AppLayout from '@/layouts/AppLayout';
import { SLOT_LABELS, viewerWindow } from '@/lib/booking';
import type { BookingSlot } from '@/types/models';
import type { Paginator } from '@/types/pagination';

interface BookingRow {
    id: number;
    date: string;
    status: 'booked' | 'cancelled';
    slot: BookingSlot;
    /** Exact UTC start and end, worked out in the building's timezone. */
    startsAt: string;
    endsAt: string;
    /** The building's IANA timezone. */
    timezone: string;
    seriesId: number | null;
    repeatsWeekly: boolean;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
    locationName: string;
    canCancel: boolean;
}

interface Props {
    tab: 'upcoming' | 'past';
    bookings: Paginator<BookingRow>;
}

function weekLabel(weekStart: Date): string {
    const thisWeek = startOfWeek(new Date(), { weekStartsOn: 1 });
    const diff = Math.round((weekStart.getTime() - thisWeek.getTime()) / (7 * 24 * 60 * 60 * 1000));
    if (diff === 0) return 'This week';
    if (diff === 1) return 'Next week';
    if (diff === -1) return 'Last week';
    return `Week of ${format(weekStart, 'd MMM yyyy')}`;
}

export default function MyBookings({ tab, bookings }: Props) {
    const tabs = [
        { value: 'upcoming', label: 'Upcoming', icon: CalendarDays },
        { value: 'past', label: 'Past', icon: History },
    ] as const;

    const groups = new Map<string, { start: Date; items: BookingRow[] }>();
    for (const booking of bookings.data) {
        const start = startOfWeek(parseISO(booking.date), { weekStartsOn: 1 });
        const key = format(start, 'yyyy-MM-dd');
        const group = groups.get(key);
        if (group) {
            group.items.push(booking);
        } else {
            groups.set(key, { start, items: [booking] });
        }
    }

    return (
        <AppLayout>
            <Head title="My bookings" />
            <div className="flex flex-col gap-6">
                <PageHeader
                    title="My bookings"
                    description="Every seat you reserved, upcoming and past."
                    actions={
                        <Button asChild>
                            <Link href="/book">
                                <CalendarPlus /> Book a seat
                            </Link>
                        </Button>
                    }
                />

                <div className="flex w-fit items-center gap-1 rounded-lg border p-1">
                    {tabs.map((item) => {
                        const active = tab === item.value;
                        return (
                            <Button key={item.value} asChild variant={active ? 'default' : 'ghost'} size="sm">
                                <Link
                                    href={`/my-bookings?tab=${item.value}`}
                                    preserveScroll
                                    aria-current={active ? 'page' : undefined}
                                >
                                    <item.icon />
                                    {item.label}
                                    {active && (
                                        <span className="ml-0.5 rounded-full bg-background/20 px-1.5 text-[10px] font-semibold tabular-nums">
                                            {bookings.total}
                                        </span>
                                    )}
                                </Link>
                            </Button>
                        );
                    })}
                </div>

                <Card>
                    <CardContent className="flex flex-col gap-5">
                        {bookings.data.length === 0 ? (
                            <div className="flex flex-col items-center gap-3 py-10 text-center">
                                <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                                    {tab === 'upcoming' ? (
                                        <CalendarX2 className="size-6 text-muted-foreground" />
                                    ) : (
                                        <History className="size-6 text-muted-foreground" />
                                    )}
                                </span>
                                <div>
                                    <p className="font-medium">
                                        {tab === 'upcoming' ? 'No upcoming bookings' : 'Nothing in the past yet'}
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                        {tab === 'upcoming'
                                            ? 'Book a seat and it will show up here.'
                                            : 'Once a booking date passes, it moves here.'}
                                    </p>
                                </div>
                                <Button asChild size="sm">
                                    <Link href="/book">
                                        <CalendarPlus /> Book a seat
                                    </Link>
                                </Button>
                            </div>
                        ) : (
                            [...groups.values()].map((group) => (
                                <section key={group.start.toISOString()} className="flex flex-col gap-2">
                                    <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                        {weekLabel(group.start)}
                                        <span className="h-px flex-1 bg-border" />
                                    </h2>
                                    <ul className="flex flex-col gap-2">
                                        {group.items.map((booking) => {
                                            const date = parseISO(booking.date);
                                            return (
                                                <li
                                                    key={booking.id}
                                                    className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                                                >
                                                    <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-lg bg-muted/60">
                                                        <span className="text-lg font-semibold leading-none">
                                                            {format(date, 'd')}
                                                        </span>
                                                        <span className="text-[10px] uppercase text-muted-foreground">
                                                            {format(date, 'EEE')}
                                                        </span>
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                                                            {booking.seatLabel}
                                                            <Badge variant="outline">{SLOT_LABELS[booking.slot]}</Badge>
                                                            {booking.repeatsWeekly && (
                                                                <Badge variant="secondary" className="gap-1">
                                                                    <Repeat className="size-3" /> Repeats weekly
                                                                </Badge>
                                                            )}
                                                            <Badge
                                                                variant={
                                                                    booking.status === 'booked' && tab === 'upcoming'
                                                                        ? 'secondary'
                                                                        : 'outline'
                                                                }
                                                            >
                                                                {booking.status === 'cancelled'
                                                                    ? 'Cancelled'
                                                                    : tab === 'past'
                                                                      ? 'Done'
                                                                      : 'Booked'}
                                                            </Badge>
                                                        </p>
                                                        <p className="truncate text-xs text-muted-foreground">
                                                            {booking.floorName} · {booking.locationName}
                                                        </p>
                                                        {viewerWindow(
                                                            booking.startsAt,
                                                            booking.endsAt,
                                                            booking.timezone,
                                                        ) && (
                                                            <p
                                                                className="truncate text-xs text-muted-foreground"
                                                                title={`Office time: ${booking.timezone}`}
                                                            >
                                                                {viewerWindow(
                                                                    booking.startsAt,
                                                                    booking.endsAt,
                                                                    booking.timezone,
                                                                )}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {booking.floorId !== null && (
                                                            <Button asChild variant="outline" size="sm">
                                                                <Link
                                                                    href={`/floors/${booking.floorId}?date=${booking.date}`}
                                                                >
                                                                    View
                                                                </Link>
                                                            </Button>
                                                        )}
                                                        {booking.canCancel && (
                                                            <>
                                                                <CancelBookingButton
                                                                    bookingId={booking.id}
                                                                    seatLabel={booking.seatLabel}
                                                                    date={format(date, 'EEE d MMM')}
                                                                    label={
                                                                        booking.repeatsWeekly
                                                                            ? 'Cancel this day'
                                                                            : undefined
                                                                    }
                                                                />
                                                                {booking.repeatsWeekly && booking.seriesId !== null && (
                                                                    <CancelSeriesButton
                                                                        seriesId={booking.seriesId}
                                                                        seatLabel={booking.seatLabel}
                                                                    />
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))
                        )}
                        <Pagination links={bookings.links} />
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
