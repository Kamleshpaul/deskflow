import { Head, Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { format, formatDistance, parseISO } from 'date-fns';
import {
    Activity,
    Armchair,
    CalendarDays,
    CalendarPlus,
    CheckCircle2,
    CircleDot,
    LayoutGrid,
    TrendingUp,
    XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import CancelBookingButton from '@/components/bookings/CancelBookingButton';
import FloorBooker, { type FloorMapData } from '@/components/floor/FloorBooker';
import MeterList from '@/components/charts/MeterList';
import Sparkline from '@/components/charts/Sparkline';
import StatTile from '@/components/charts/StatTile';
import OccupancyChart from '@/components/dashboard/OccupancyChart';
import type { OccupancyDay } from '@/components/dashboard/OccupancyChart';
import FavoritesTodayCard from '@/components/favorites/FavoritesTodayCard';
import PageHeader from '@/components/page-header';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import AppLayout from '@/layouts/AppLayout';
import { SLOT_LABELS } from '@/lib/booking';
import type { SharedProps } from '@/types/auth';
import type { FavoriteSeatSummary } from '@/types/favorites';
import type { BookingSlot } from '@/types/models';

interface MyBookingToday {
    id: number;
    seatId: number;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
    slot: BookingSlot;
}

interface TodayStats {
    date: string;
    booked: number;
    activeSeats: number;
    occupancy: number;
    canBook: boolean;
    myBooking: MyBookingToday | null;
}

interface UpcomingBooking {
    id: number;
    date: string;
    seatId: number;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
    locationName: string;
    slot: BookingSlot;
}

interface FloorOccupancy {
    id: number;
    name: string;
    buildingName: string;
    locationName: string;
    booked: number;
    total: number;
    occupancy: number;
}

interface ActivityItem {
    id: string;
    type: 'created' | 'cancelled';
    userName: string;
    seatLabel: string;
    floorName: string;
    date?: string;
    slot?: BookingSlot;
    at: string;
}

interface MapFloor {
    id: number;
    name: string;
    buildingName: string;
}

interface Props {
    location: { id: number; name: string } | null;
    floorMap: FloorMapData | null;
    mapFloors: MapFloor[];
    today: TodayStats;
    occupancy: OccupancyDay[];
    upcoming: UpcomingBooking[];
    floors: FloorOccupancy[];
    activity: ActivityItem[];
    favoriteSeats: FavoriteSeatSummary[];
}

function shortDate(date: string): string {
    return format(parseISO(date), 'EEE d MMM');
}

function initials(name: string): string {
    return name
        .split(' ')
        .map((part) => part.charAt(0))
        .slice(0, 2)
        .join('')
        .toUpperCase();
}

/** Half days count as 0.5, so print "2.5" without a trailing ".0". */
function seatDays(value: number): string {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const MAP_RELOAD = ['floorMap'];

/** "+4", "−2.5" or "0", for a change against last week. */
function signed(value: number): string {
    const rounded = Math.round(value * 10) / 10;
    if (rounded === 0) return '0';
    return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`;
}

export default function Dashboard({
    location,
    floorMap,
    mapFloors,
    today: todayProp,
    occupancy,
    upcoming,
    floors,
    activity: initialActivity,
    favoriteSeats,
}: Props) {
    const { currentCompany } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;
    // Admins run the office; only members book, so admins get the overview without the booking parts.
    const isAdmin = currentCompany?.role === 'admin';

    // The history runs from the same weekday last week to six days ahead.
    const todayIndex = occupancy.findIndex((day) => day.isToday);
    const lastWeek = todayIndex >= 7 ? occupancy[todayIndex - 7] : null;
    const pastWeek = todayIndex >= 0 ? occupancy.slice(Math.max(0, todayIndex - 7), todayIndex + 1) : [];
    const weekAhead = todayIndex >= 0 ? occupancy.slice(todayIndex) : [];

    const [today, setToday] = useState(todayProp);
    const [activity, setActivity] = useState(initialActivity);
    const [clock, setClock] = useState(() => new Date());
    const reloadTimer = useRef<number | null>(null);
    const connection = useConnectionStatus();

    useEffect(() => {
        setToday(todayProp);
    }, [todayProp]);

    // Keep the "3 minutes ago" labels honest without a page reload.
    useEffect(() => {
        const timer = window.setInterval(() => setClock(new Date()), 30_000);
        return () => window.clearInterval(timer);
    }, []);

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
            router.reload({ only: ['today', 'occupancy', 'floors', 'favoriteSeats'] });
        }, 1000);
    }, []);

    const pushActivity = useCallback((item: Omit<ActivityItem, 'id' | 'at'>) => {
        setActivity((current) =>
            [
                {
                    ...item,
                    id: `${item.type}-${item.seatLabel}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    at: new Date().toISOString(),
                },
                ...current,
            ].slice(0, 20),
        );
    }, []);

    // The numbers and the feed cover your location only, so changes on other floors are skipped.
    const floorIds = new Set(mapFloors.map((floor) => floor.id));

    useCompanyChannel(companyId, {
        BookingCreated: (event) => {
            if (!floorIds.has(event.floor_id)) {
                return;
            }
            pushActivity({
                type: 'created',
                userName: event.user_name,
                seatLabel: event.seat_label,
                floorName: event.floor_name,
                slot: event.slot,
            });
            scheduleReload();
        },
        BookingCancelled: (event) => {
            if (!floorIds.has(event.floor_id)) {
                return;
            }
            pushActivity({
                type: 'cancelled',
                userName: event.user_name,
                seatLabel: event.seat_label,
                floorName: event.floor_name,
                slot: event.slot,
            });
            scheduleReload();
        },
    });

    const connectionClass =
        connection === 'connected'
            ? 'bg-success'
            : connection === 'failed' || connection === 'disconnected'
              ? 'bg-destructive'
              : 'animate-pulse bg-warning';

    return (
        <AppLayout>
            <Head title="Dashboard" />
            <div className="flex flex-col gap-6">
                <PageHeader
                    title="Dashboard"
                    description={`${location ? `${location.name} · ` : ''}${format(parseISO(today.date), 'EEEE d MMMM')}`}
                    actions={
                        <Badge variant="outline" className="gap-1.5 font-normal capitalize">
                            <span className={`inline-block size-2 rounded-full ${connectionClass}`} />
                            {connection}
                        </Badge>
                    }
                />

                {isAdmin ? (
                    mapFloors.length === 0 && (
                        <Card>
                            <CardContent className="flex flex-col items-start gap-2 py-6">
                                <h2 className="text-lg font-medium">No floors here yet</h2>
                                <p className="text-sm text-muted-foreground">
                                    {location
                                        ? `${location.name} has no floors with seats yet.`
                                        : 'Your company has no locations yet.'}{' '}
                                    Add a building and a floor so members can start booking.
                                </p>
                                <Button asChild size="sm">
                                    <Link href="/admin/locations">Set up locations</Link>
                                </Button>
                            </CardContent>
                        </Card>
                    )
                ) : (
                    <Card id="book">
                        <CardContent className="flex flex-col gap-4">
                            {floorMap ? (
                                <FloorBooker
                                    map={floorMap}
                                    reloadOnly={MAP_RELOAD}
                                    onNavigate={(params) =>
                                        router.get(
                                            '/dashboard',
                                            { ...params, floor: floorMap.floor.id },
                                            { preserveState: true, preserveScroll: true, only: MAP_RELOAD },
                                        )
                                    }
                                    title={
                                        <div className="flex min-w-0 flex-col gap-2">
                                            <h2 className="text-lg font-medium">
                                                Book a seat for {format(parseISO(floorMap.date), 'EEEE d MMMM')}
                                            </h2>
                                            {mapFloors.length > 1 ? (
                                                <div
                                                    className="flex flex-wrap items-center gap-1"
                                                    role="group"
                                                    aria-label="Floor"
                                                >
                                                    {mapFloors.map((floor) => (
                                                        <Button
                                                            key={floor.id}
                                                            size="sm"
                                                            variant={
                                                                floor.id === floorMap.floor.id ? 'default' : 'secondary'
                                                            }
                                                            aria-pressed={floor.id === floorMap.floor.id}
                                                            onClick={() =>
                                                                router.get(
                                                                    '/dashboard',
                                                                    {
                                                                        date: floorMap.date,
                                                                        slot: floorMap.slot,
                                                                        floor: floor.id,
                                                                    },
                                                                    {
                                                                        preserveState: true,
                                                                        preserveScroll: true,
                                                                        only: MAP_RELOAD,
                                                                    },
                                                                )
                                                            }
                                                        >
                                                            {floor.name}
                                                            <span className="font-normal opacity-70">
                                                                · {floor.buildingName}
                                                            </span>
                                                        </Button>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-sm text-muted-foreground">
                                                    {floorMap.floor.name} · {floorMap.building.name}
                                                </p>
                                            )}
                                        </div>
                                    }
                                />
                            ) : (
                                <div className="flex flex-col items-start gap-2 py-6">
                                    <h2 className="text-lg font-medium">No floors here yet</h2>
                                    <p className="text-sm text-muted-foreground">
                                        {location
                                            ? `${location.name} has no floors with seats yet.`
                                            : 'Your company has no locations yet.'}{' '}
                                        Ask an admin to add one, or pick another location at the top.
                                    </p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}

                <div className={`grid gap-4 sm:grid-cols-2 ${isAdmin ? 'lg:grid-cols-3' : 'xl:grid-cols-4'}`}>
                    <StatTile
                        label="Booked today"
                        icon={CheckCircle2}
                        value={seatDays(today.booked)}
                        hint={`of ${today.activeSeats} active seats`}
                        delta={
                            lastWeek && {
                                value: today.booked - lastWeek.booked,
                                text: signed(today.booked - lastWeek.booked),
                                against: `vs last ${format(parseISO(lastWeek.date), 'EEE')}`,
                            }
                        }
                    >
                        <Sparkline values={pastWeek.map((day) => day.booked)} />
                    </StatTile>
                    <StatTile
                        label="Occupancy"
                        icon={TrendingUp}
                        value={`${today.occupancy}%`}
                        hint="of active seats booked today"
                        delta={
                            lastWeek && {
                                value: today.occupancy - lastWeek.occupancy,
                                text: `${signed(today.occupancy - lastWeek.occupancy)} pts`,
                                against: `vs last ${format(parseISO(lastWeek.date), 'EEE')}`,
                            }
                        }
                    >
                        <div
                            className="h-2 overflow-hidden rounded-full bg-primary/12"
                            role="meter"
                            aria-valuenow={today.occupancy}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Today's occupancy"
                        >
                            <div
                                className="h-full rounded-full bg-primary transition-[width] duration-500"
                                style={{ width: `${Math.min(today.occupancy, 100)}%` }}
                            />
                        </div>
                    </StatTile>
                    <StatTile
                        label="Seats free"
                        icon={Armchair}
                        value={seatDays(Math.max(today.activeSeats - today.booked, 0))}
                        hint="still available today"
                    >
                        {weekAhead.length > 1 && (
                            <div className="flex flex-col gap-1">
                                <Sparkline
                                    values={weekAhead.map((day) => Math.max(day.total - day.booked, 0))}
                                    markIndex={0}
                                    max={today.activeSeats}
                                />
                                <p className="text-[11px] text-muted-foreground">Free seats over the next week</p>
                            </div>
                        )}
                    </StatTile>
                    {!isAdmin && (
                        <Card className="h-full">
                            <CardContent className="flex h-full flex-col gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-sm text-muted-foreground">My seat today</p>
                                    <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
                                </div>
                                {today.myBooking ? (
                                    <div className="mt-auto flex flex-col items-start gap-1">
                                        <p className="text-3xl font-semibold tracking-tight">
                                            {today.myBooking.seatLabel}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {SLOT_LABELS[today.myBooking.slot]} · {today.myBooking.floorName}
                                        </p>
                                        {today.myBooking.floorId !== null && (
                                            <Button asChild variant="outline" size="sm" className="mt-1">
                                                <Link
                                                    href={
                                                        floorIds.has(today.myBooking.floorId)
                                                            ? `/dashboard?date=${today.date}&floor=${today.myBooking.floorId}#book`
                                                            : `/floors/${today.myBooking.floorId}?date=${today.date}`
                                                    }
                                                >
                                                    View on map
                                                </Link>
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="mt-auto flex flex-col items-start gap-2">
                                        <p className="text-sm font-medium">No seat booked yet</p>
                                        <Button asChild size="sm">
                                            <a href="#book">
                                                <CalendarPlus /> Book a seat
                                            </a>
                                        </Button>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </div>

                {!isAdmin && (
                    <FavoritesTodayCard
                        favorites={favoriteSeats}
                        date={today.date}
                        canBook={today.canBook}
                        hasBooking={today.myBooking !== null}
                    />
                )}

                <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <TrendingUp className="size-4" /> Occupancy around today
                            </CardTitle>
                            <CardDescription>
                                Last week and the week ahead. Days ahead show the bookings made so far.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <OccupancyChart days={occupancy} />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <LayoutGrid className="size-4" /> Occupancy by floor
                            </CardTitle>
                            <CardDescription>Today, per floor.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {floors.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No floors have been set up yet.</p>
                            ) : (
                                <MeterList
                                    label="Occupancy by floor today"
                                    rows={floors.map((floor) => ({
                                        key: floor.id,
                                        name: floor.name,
                                        sub: floor.buildingName,
                                        value: floor.occupancy,
                                        figure: `${seatDays(floor.booked)}/${floor.total} · ${floor.occupancy}%`,
                                    }))}
                                />
                            )}
                        </CardContent>
                    </Card>
                </div>

                <div className={`grid gap-4 ${isAdmin ? '' : 'lg:grid-cols-2'}`}>
                    {!isAdmin && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <CalendarDays className="size-4" /> My upcoming bookings
                                </CardTitle>
                                <CardDescription>Your next reservations.</CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-2">
                                {upcoming.length === 0 && (
                                    <p className="text-sm text-muted-foreground">
                                        Nothing booked yet.{' '}
                                        <Link href="/book" className="underline">
                                            Find a seat
                                        </Link>
                                        .
                                    </p>
                                )}
                                {upcoming.map((booking) => (
                                    <div
                                        key={booking.id}
                                        className="flex items-center justify-between gap-2 rounded-lg border p-3"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">
                                                {booking.seatLabel}
                                                <span className="ml-1 font-normal text-muted-foreground">
                                                    · {booking.floorName}
                                                </span>
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {shortDate(booking.date)} · {SLOT_LABELS[booking.slot]} ·{' '}
                                                {booking.locationName}
                                            </p>
                                        </div>
                                        <CancelBookingButton
                                            bookingId={booking.id}
                                            seatLabel={booking.seatLabel}
                                            date={shortDate(booking.date)}
                                        />
                                    </div>
                                ))}
                                <Button asChild variant="ghost" size="sm" className="self-start">
                                    <Link href="/my-bookings">All my bookings</Link>
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Activity className="size-4" /> Live activity
                                <Badge variant="secondary" className="ml-auto">
                                    <CircleDot className="size-3" /> realtime
                                </Badge>
                            </CardTitle>
                            <CardDescription>Bookings and cancellations across the company.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {activity.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-8 text-center">
                                    <span className="flex size-10 items-center justify-center rounded-full bg-muted">
                                        <Activity className="size-5 text-muted-foreground" />
                                    </span>
                                    <p className="text-sm text-muted-foreground">
                                        No activity yet. Bookings and cancellations show up here live.
                                    </p>
                                </div>
                            ) : (
                                <ol className="flex max-h-96 flex-col gap-0.5 overflow-y-auto pr-1">
                                    {activity.map((item) => {
                                        const Icon = item.type === 'created' ? CheckCircle2 : XCircle;
                                        return (
                                            <li
                                                key={item.id}
                                                className="flex items-start gap-2.5 rounded-lg px-2 py-2 text-sm animate-in fade-in slide-in-from-top-1 hover:bg-muted/50"
                                            >
                                                <Avatar className="mt-0.5 size-7 shrink-0">
                                                    <AvatarFallback className="text-[10px] font-medium">
                                                        {initials(item.userName)}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div className="min-w-0 flex-1">
                                                    <p className="leading-snug">
                                                        <span className="font-medium">{item.userName}</span>{' '}
                                                        {item.type === 'created' ? 'booked' : 'cancelled'}{' '}
                                                        <span className="font-medium">{item.seatLabel}</span>{' '}
                                                        {item.slot && (
                                                            <span className="text-muted-foreground">
                                                                ({SLOT_LABELS[item.slot]}){' '}
                                                            </span>
                                                        )}
                                                        <span className="text-muted-foreground">
                                                            on {item.floorName}
                                                        </span>
                                                    </p>
                                                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                                        <Icon
                                                            className={
                                                                item.type === 'created'
                                                                    ? 'size-3 text-success'
                                                                    : 'size-3 text-destructive'
                                                            }
                                                        />
                                                        {formatDistance(parseISO(item.at), clock, {
                                                            addSuffix: true,
                                                        })}
                                                    </p>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ol>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </AppLayout>
    );
}
