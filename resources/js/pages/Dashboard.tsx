import { Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';

interface MyBookingToday {
    id: number;
    seatId: number;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
}

interface TodayStats {
    date: string;
    booked: number;
    activeSeats: number;
    occupancy: number;
    myBooking: MyBookingToday | null;
}

interface OccupancyDay {
    date: string;
    booked: number;
    total: number;
    occupancy: number;
    isToday: boolean;
}

interface UpcomingBooking {
    id: number;
    date: string;
    seatId: number;
    seatLabel: string;
    floorId: number | null;
    floorName: string;
    locationName: string;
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
    at: string;
}

interface Props {
    today: TodayStats;
    occupancy: OccupancyDay[];
    upcoming: UpcomingBooking[];
    floors: FloorOccupancy[];
    activity: ActivityItem[];
}

function shortDate(date: string): string {
    return format(parseISO(date), 'EEE d MMM');
}

export default function Dashboard({ today: todayProp, occupancy, upcoming, floors, activity: initialActivity }: Props) {
    const { currentCompany } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;

    const [today, setToday] = useState(todayProp);
    const [activity, setActivity] = useState(initialActivity);
    const reloadTimer = useRef<number | null>(null);
    const connection = useConnectionStatus();

    useEffect(() => {
        setToday(todayProp);
    }, [todayProp]);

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
            router.reload({ only: ['today', 'occupancy', 'floors'] });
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

    useCompanyChannel(companyId, {
        DashboardStatsUpdated: (event) => {
            setToday((current) =>
                event.date === current.date
                    ? {
                          ...current,
                          booked: event.booked,
                          activeSeats: event.total_active_seats,
                          occupancy: event.occupancy,
                      }
                    : current,
            );
        },
        BookingCreated: (event) => {
            pushActivity({
                type: 'created',
                userName: event.user_name,
                seatLabel: event.seat_label,
                floorName: event.floor_name,
            });
            scheduleReload();
        },
        BookingCancelled: (event) => {
            pushActivity({
                type: 'cancelled',
                userName: event.user_name,
                seatLabel: event.seat_label,
                floorName: event.floor_name,
            });
            scheduleReload();
        },
    });

    const connectionClass =
        connection === 'connected'
            ? 'bg-emerald-500'
            : connection === 'failed' || connection === 'disconnected'
              ? 'bg-rose-500'
              : 'animate-pulse bg-amber-500';

    return (
        <AppLayout>
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight">{currentCompany?.name ?? 'Dashboard'}</h1>
                        <p className="flex items-center gap-2 text-muted-foreground">
                            <span
                                className={`inline-block size-2 rounded-full ${connectionClass}`}
                                title={`Realtime: ${connection}`}
                            />
                            Live overview for {format(parseISO(today.date), 'EEEE d MMMM')} · realtime {connection}
                        </p>
                    </div>
                    <Button asChild>
                        <Link href="/book">
                            <CalendarPlus /> Book a seat
                        </Link>
                    </Button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="flex items-center gap-1.5">
                                <CheckCircle2 className="size-3.5" /> Booked today
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <p className="text-3xl font-semibold">{today.booked}</p>
                            <p className="text-xs text-muted-foreground">of {today.activeSeats} active seats</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="flex items-center gap-1.5">
                                <TrendingUp className="size-3.5" /> Occupancy
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            <p className="text-3xl font-semibold">{today.occupancy}%</p>
                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                                <div
                                    className="h-full rounded-full bg-primary transition-all duration-500"
                                    style={{ width: `${Math.min(today.occupancy, 100)}%` }}
                                />
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="flex items-center gap-1.5">
                                <Armchair className="size-3.5" /> Seats free
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <p className="text-3xl font-semibold">{Math.max(today.activeSeats - today.booked, 0)}</p>
                            <p className="text-xs text-muted-foreground">still available today</p>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="pb-2">
                            <CardDescription className="flex items-center gap-1.5">
                                <CalendarDays className="size-3.5" /> My seat today
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {today.myBooking ? (
                                <div className="flex flex-col items-start gap-1">
                                    <p className="text-2xl font-semibold">{today.myBooking.seatLabel}</p>
                                    <p className="text-xs text-muted-foreground">{today.myBooking.floorName}</p>
                                    {today.myBooking.floorId !== null && (
                                        <Button asChild variant="outline" size="sm" className="mt-1">
                                            <Link href={`/floors/${today.myBooking.floorId}?date=${today.date}`}>
                                                View on map
                                            </Link>
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <div className="flex flex-col items-start gap-1">
                                    <p className="text-sm font-medium">No seat booked yet</p>
                                    <Button asChild size="sm" className="mt-1">
                                        <Link href="/book">
                                            <CalendarPlus /> Book a seat
                                        </Link>
                                    </Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <TrendingUp className="size-4" /> Occupancy around today
                            </CardTitle>
                            <CardDescription>Booked seats out of all active seats, 14 days.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="flex h-32 items-end gap-1">
                                {occupancy.map((day) => (
                                    <div
                                        key={day.date}
                                        className="group flex h-full flex-1 flex-col justify-end"
                                        title={`${shortDate(day.date)}: ${day.booked}/${day.total} seats (${day.occupancy}%)`}
                                    >
                                        <div
                                            className={`w-full rounded-t transition-all duration-500 ${
                                                day.isToday ? 'bg-primary' : 'bg-primary/35 group-hover:bg-primary/60'
                                            }`}
                                            style={{ height: `${Math.max(day.occupancy, 1)}%` }}
                                        />
                                    </div>
                                ))}
                            </div>
                            <div className="mt-1 flex gap-1">
                                {occupancy.map((day) => (
                                    <span
                                        key={day.date}
                                        className={`flex-1 text-center text-[10px] ${
                                            day.isToday ? 'font-semibold text-foreground' : 'text-muted-foreground'
                                        }`}
                                    >
                                        {format(parseISO(day.date), 'EEEEE')}
                                    </span>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <LayoutGrid className="size-4" /> Occupancy by floor
                            </CardTitle>
                            <CardDescription>Today, per floor.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                            {floors.length === 0 && (
                                <p className="text-sm text-muted-foreground">No floors have been set up yet.</p>
                            )}
                            {floors.map((floor) => (
                                <div key={floor.id} className="flex flex-col gap-1">
                                    <div className="flex items-baseline justify-between gap-2 text-sm">
                                        <span className="truncate font-medium">
                                            {floor.name}
                                            <span className="ml-1 font-normal text-muted-foreground">
                                                · {floor.buildingName}
                                            </span>
                                        </span>
                                        <span className="shrink-0 text-xs text-muted-foreground">
                                            {floor.booked}/{floor.total} · {floor.occupancy}%
                                        </span>
                                    </div>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                        <div
                                            className="h-full rounded-full bg-primary transition-all duration-500"
                                            style={{ width: `${Math.min(floor.occupancy, 100)}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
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
                                            {shortDate(booking.date)} · {booking.locationName}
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
                                <p className="text-sm text-muted-foreground">No activity yet.</p>
                            ) : (
                                <ol className="flex max-h-96 flex-col gap-1.5 overflow-y-auto">
                                    {activity.map((item) => (
                                        <li
                                            key={item.id}
                                            className={`flex items-start gap-2 rounded-md border-l-2 px-2 py-1.5 text-sm animate-in fade-in slide-in-from-top-1 ${
                                                item.type === 'created' ? 'border-emerald-500' : 'border-rose-500'
                                            }`}
                                        >
                                            {item.type === 'created' ? (
                                                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                                            ) : (
                                                <XCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                                            )}
                                            <p className="min-w-0">
                                                <span className="font-medium">{item.userName}</span>{' '}
                                                {item.type === 'created' ? 'booked' : 'cancelled'}{' '}
                                                <span className="font-medium">{item.seatLabel}</span> on{' '}
                                                {item.floorName}
                                                <span className="text-muted-foreground">
                                                    {' '}
                                                    · {formatDistanceToNow(new Date(item.at), { addSuffix: true })}
                                                </span>
                                            </p>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </AppLayout>
    );
}
