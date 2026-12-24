import { Head, router } from '@inertiajs/react';
import { format, parseISO, startOfMonth, subDays } from 'date-fns';
import {
    Armchair,
    CalendarRange,
    Download,
    Filter,
    RotateCcw,
    TrendingUp,
    UserRound,
    Users,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import DatePicker from '@/components/date-picker';
import EmptyState from '@/components/admin/EmptyState';
import PageHeader from '@/components/page-header';
import OccupancyOverTime from '@/components/reports/OccupancyOverTime';
import type { DailyPoint } from '@/components/reports/OccupancyOverTime';
import WeekdayPattern from '@/components/reports/WeekdayPattern';
import type { WeekdayPoint } from '@/components/reports/WeekdayPattern';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Sparkline from '@/components/charts/Sparkline';
import StatTile from '@/components/charts/StatTile';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';

interface Option {
    id: number;
    name: string;
}

interface BuildingOption extends Option {
    locationId: number;
}

interface RoomOption extends Option {
    buildingId: number;
    locationId: number | null;
}

interface Filters {
    from: string;
    to: string;
    locationId: number | null;
    buildingId: number | null;
    roomId: number | null;
    weekdaysOnly: boolean;
}

interface Summary {
    averageOccupancy: number;
    peak: { date: string; occupancy: number } | null;
    seatDays: number;
    bookings: number;
    uniquePeople: number;
    cancellations: number;
    cancellationRate: number;
    averageBookingsPerPerson: number;
    activeSeats: number;
    includedDays: number;
}

interface RoomRow {
    id: number;
    name: string;
    buildingName: string;
    locationName: string;
    removed: boolean;
    activeSeats: number;
    bookings: number;
    seatDays: number;
    occupancy: number;
}

interface SeatRow {
    id: number;
    label: string;
    roomName: string;
    buildingName: string;
    locationName: string;
    active: boolean;
    removed: boolean;
    bookings: number;
    seatDays: number;
}

interface PersonRow {
    id: number;
    name: string;
    email: string;
    bookings: number;
    seatDays: number;
}

interface Props {
    today: string;
    filters: Filters;
    options: {
        locations: Option[];
        buildings: BuildingOption[];
        rooms: RoomOption[];
    };
    /** The chosen dates were too long, so the report starts later than asked. */
    rangeShortened: boolean;
    report: {
        summary: Summary;
        daily: DailyPoint[];
        bucket: 'day' | 'week';
        weekdayPattern: WeekdayPoint[];
        rooms: RoomRow[];
        topSeats: SeatRow[];
        leastSeats: SeatRow[];
        people: PersonRow[];
    };
}

const ALL = 'all';

function number(value: number): string {
    return new Intl.NumberFormat().format(value);
}

function ExportMenu({ filters }: { filters: Filters }) {
    function href(type: 'daily' | 'rooms' | 'seats' | 'people'): string {
        const params = new URLSearchParams({ from: filters.from, to: filters.to, type });
        if (filters.locationId) params.set('location_id', String(filters.locationId));
        if (filters.buildingId) params.set('building_id', String(filters.buildingId));
        if (filters.roomId) params.set('room_id', String(filters.roomId));
        if (filters.weekdaysOnly) params.set('weekdays_only', '1');

        return `/admin/reports/export?${params.toString()}`;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline">
                    <Download /> Export CSV
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Download this report</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {(
                    [
                        ['daily', 'Daily occupancy'],
                        ['rooms', 'By room'],
                        ['seats', 'By seat'],
                        ['people', 'By person'],
                    ] as const
                ).map(([type, label]) => (
                    <DropdownMenuItem key={type} asChild>
                        <a href={href(type)} className="w-full">
                            {label}
                        </a>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export default function Reports({ today, filters, options, rangeShortened, report }: Props) {
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);
    const [locationId, setLocationId] = useState(filters.locationId ? String(filters.locationId) : ALL);
    const [buildingId, setBuildingId] = useState(filters.buildingId ? String(filters.buildingId) : ALL);
    const [roomId, setRoomId] = useState(filters.roomId ? String(filters.roomId) : ALL);
    const [weekdaysOnly, setWeekdaysOnly] = useState(filters.weekdaysOnly);

    useEffect(() => {
        setFrom(filters.from);
        setTo(filters.to);
        setLocationId(filters.locationId ? String(filters.locationId) : ALL);
        setBuildingId(filters.buildingId ? String(filters.buildingId) : ALL);
        setRoomId(filters.roomId ? String(filters.roomId) : ALL);
        setWeekdaysOnly(filters.weekdaysOnly);
    }, [filters]);

    const { summary } = report;

    function params(): Record<string, string> {
        const values: Record<string, string> = {};
        if (from) values.from = from;
        if (to) values.to = to;
        if (locationId !== ALL) values.location_id = locationId;
        if (buildingId !== ALL) values.building_id = buildingId;
        if (roomId !== ALL) values.room_id = roomId;
        if (weekdaysOnly) values.weekdays_only = '1';

        return values;
    }

    function visit(overrides: Record<string, string> = {}) {
        router.get('/admin/reports', { ...params(), ...overrides }, { preserveState: true, preserveScroll: true });
    }

    function preset(days: number) {
        visit({
            from: format(subDays(parseISO(today), days - 1), 'yyyy-MM-dd'),
            to: today,
        });
    }

    function thisMonth() {
        visit({ from: format(startOfMonth(parseISO(today)), 'yyyy-MM-dd'), to: today });
    }

    function reset() {
        router.get('/admin/reports', {}, { preserveState: true, preserveScroll: true });
    }

    const visibleBuildings =
        locationId === ALL ? options.buildings : options.buildings.filter((b) => String(b.locationId) === locationId);
    const visibleRooms = options.rooms.filter(
        (room) =>
            (buildingId === ALL || String(room.buildingId) === buildingId) &&
            (locationId === ALL || String(room.locationId) === locationId),
    );

    const tiles = [
        {
            label: 'Average occupancy',
            value: `${summary.averageOccupancy}%`,
            hint: `${summary.seatDays} seat-days over ${summary.activeSeats} seats × ${summary.includedDays} days`,
            icon: TrendingUp,
        },
        {
            label: 'Peak day',
            value: summary.peak ? `${summary.peak.occupancy}%` : '–',
            hint: summary.peak ? format(parseISO(summary.peak.date), 'EEE d MMM yyyy') : 'No days in range',
            icon: CalendarRange,
        },
        {
            label: 'Seat-days booked',
            value: number(summary.seatDays),
            hint: `${number(summary.bookings)} bookings`,
            icon: Armchair,
        },
        {
            label: 'Unique people',
            value: number(summary.uniquePeople),
            hint: 'Distinct bookers in range',
            icon: Users,
        },
        {
            label: 'Cancellation rate',
            value: `${summary.cancellationRate}%`,
            hint: `${number(summary.cancellations)} cancelled`,
            icon: XCircle,
        },
        {
            label: 'Avg bookings / person',
            value: summary.averageBookingsPerPerson,
            hint: `${number(summary.bookings)} booked by ${number(summary.uniquePeople)}`,
            icon: UserRound,
        },
    ];

    return (
        <AppLayout>
            <Head title="Reports" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Utilization reports"
                    description="How full your office is across a date range. Occupancy divides booked seat-days by today's active seats in the selected rooms, so a seat added mid-range counts for every day. Removed seats count until the day they were removed."
                    actions={<ExportMenu filters={filters} />}
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Filter className="size-4" /> Filters
                        </CardTitle>
                        <CardDescription>
                            Presets count back from today in the company's default timezone; each booking keeps its own
                            building's date. Ranges are limited to 366 days.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        {rangeShortened && (
                            <p role="status" className="text-sm text-warning-foreground dark:text-warning">
                                Reports cover at most 366 days, so this one starts on{' '}
                                {format(parseISO(filters.from), 'd MMM yyyy')}.
                            </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                            {[
                                { label: 'Last 7 days', days: 7 },
                                { label: 'Last 30 days', days: 30 },
                                { label: 'Last 90 days', days: 90 },
                            ].map((option) => (
                                <Button
                                    key={option.days}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => preset(option.days)}
                                >
                                    {option.label}
                                </Button>
                            ))}
                            <Button type="button" size="sm" variant="outline" onClick={thisMonth}>
                                This month
                            </Button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="from">From</Label>
                                <DatePicker id="from" value={from} max={to || undefined} onChange={setFrom} clearable />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="to">To</Label>
                                <DatePicker id="to" value={to} min={from || undefined} onChange={setTo} clearable />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="report-location">Location</Label>
                                <Select
                                    value={locationId}
                                    onValueChange={(value) => {
                                        setLocationId(value);
                                        setBuildingId(ALL);
                                        setRoomId(ALL);
                                    }}
                                >
                                    <SelectTrigger id="report-location" className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ALL}>All locations</SelectItem>
                                        {options.locations.map((location) => (
                                            <SelectItem key={location.id} value={String(location.id)}>
                                                {location.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="report-building">Building</Label>
                                <Select
                                    value={buildingId}
                                    onValueChange={(value) => {
                                        setBuildingId(value);
                                        setRoomId(ALL);
                                    }}
                                >
                                    <SelectTrigger id="report-building" className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ALL}>All buildings</SelectItem>
                                        {visibleBuildings.map((building) => (
                                            <SelectItem key={building.id} value={String(building.id)}>
                                                {building.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="report-room">Room</Label>
                                <Select value={roomId} onValueChange={setRoomId}>
                                    <SelectTrigger id="report-room" className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ALL}>All rooms</SelectItem>
                                        {visibleRooms.map((room) => (
                                            <SelectItem key={room.id} value={String(room.id)}>
                                                {room.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex items-end pb-2">
                                <div className="flex items-center gap-2">
                                    <Checkbox
                                        id="weekdays-only"
                                        checked={weekdaysOnly}
                                        onCheckedChange={(checked) => setWeekdaysOnly(checked === true)}
                                    />
                                    <Label htmlFor="weekdays-only">Weekdays only</Label>
                                </div>
                            </div>
                            <div className="flex items-end gap-2 pb-1 sm:col-span-2 sm:justify-end xl:col-span-2">
                                <Button type="button" size="sm" onClick={() => visit()}>
                                    Apply filters
                                </Button>
                                <Button type="button" size="sm" variant="ghost" onClick={reset}>
                                    <RotateCcw /> Reset
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {tiles.map((tile) => (
                        <StatTile
                            key={tile.label}
                            label={tile.label}
                            icon={tile.icon}
                            value={tile.value}
                            hint={tile.hint}
                        >
                            {tile.label === 'Average occupancy' && report.daily.length > 1 && (
                                <Sparkline
                                    values={report.daily.map((day) => day.occupancy)}
                                    markIndex={
                                        summary.peak
                                            ? report.daily.findIndex((day) => day.date === summary.peak?.date)
                                            : undefined
                                    }
                                />
                            )}
                        </StatTile>
                    ))}
                </div>

                <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <TrendingUp className="size-4" /> Occupancy over time
                            </CardTitle>
                            <CardDescription>
                                {report.bucket === 'week'
                                    ? 'Weekly buckets, because the range is longer than 60 days.'
                                    : 'Daily occupancy for the selected range.'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {report.daily.length === 0 ? (
                                <p className="py-8 text-center text-sm text-muted-foreground">
                                    No days match these filters.
                                </p>
                            ) : (
                                <OccupancyOverTime daily={report.daily} bucket={report.bucket} />
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <CalendarRange className="size-4" /> Weekday pattern
                            </CardTitle>
                            <CardDescription>Average occupancy per weekday.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <WeekdayPattern pattern={report.weekdayPattern} />
                        </CardContent>
                    </Card>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Occupancy by room</CardTitle>
                        <CardDescription>
                            Seat-days booked against each room's active seats × {summary.includedDays} days.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {report.rooms.length === 0 ? (
                            <p className="py-6 text-sm text-muted-foreground">
                                No rooms match these filters. Add rooms and seats first.
                            </p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Room</TableHead>
                                        <TableHead className="text-right">Active seats</TableHead>
                                        <TableHead className="text-right">Bookings</TableHead>
                                        <TableHead className="text-right">Seat-days</TableHead>
                                        <TableHead>Occupancy</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {report.rooms.map((room) => (
                                        <TableRow key={room.id}>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-medium">
                                                        {room.name}
                                                        {room.removed && (
                                                            <Badge variant="outline" className="ml-1.5">
                                                                Removed
                                                            </Badge>
                                                        )}
                                                    </span>
                                                    <span className="text-xs text-muted-foreground">
                                                        {room.buildingName} · {room.locationName}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {room.activeSeats}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">{room.bookings}</TableCell>
                                            <TableCell className="text-right tabular-nums">{room.seatDays}</TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-right text-xs tabular-nums">
                                                        {room.occupancy}%
                                                    </span>
                                                    <div
                                                        className="h-2 w-24 overflow-hidden rounded-full bg-primary/12"
                                                        aria-hidden
                                                    >
                                                        <div
                                                            className="h-full rounded-full bg-primary"
                                                            style={{ width: `${Math.min(room.occupancy, 100)}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>

                <div className="grid gap-4 lg:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <TrendingUp className="size-4" /> Most-booked seats
                            </CardTitle>
                            <CardDescription>Top 10 seats by seat-days in this range.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            {report.topSeats.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">
                                    No seats were booked in this range.
                                </p>
                            ) : (
                                report.topSeats.map((seat, index) => (
                                    <div
                                        key={seat.id}
                                        className="flex items-center justify-between gap-3 rounded-lg border p-2.5"
                                    >
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">
                                                {index + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium">{seat.label}</p>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {seat.roomName} · {seat.locationName}
                                                    {seat.removed && ' · Removed'}
                                                </p>
                                            </div>
                                        </div>
                                        <Badge variant="secondary" className="shrink-0 tabular-nums">
                                            {seat.seatDays} seat-days
                                        </Badge>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Armchair className="size-4" /> Least-used active seats
                            </CardTitle>
                            <CardDescription>10 quietest active seats, including seats nobody booked.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            {report.leastSeats.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">
                                    No active seats match these filters.
                                </p>
                            ) : (
                                report.leastSeats.map((seat) => (
                                    <div
                                        key={seat.id}
                                        className="flex items-center justify-between gap-3 rounded-lg border p-2.5"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">{seat.label}</p>
                                            <p className="truncate text-xs text-muted-foreground">
                                                {seat.roomName} · {seat.locationName}
                                            </p>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className={
                                                seat.bookings === 0
                                                    ? 'shrink-0 border-warning/40 bg-warning/10 text-warning-foreground tabular-nums dark:text-warning'
                                                    : 'shrink-0 tabular-nums'
                                            }
                                        >
                                            {seat.seatDays} seat-days
                                        </Badge>
                                    </div>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Users className="size-4" /> Top bookers
                        </CardTitle>
                        <CardDescription>The 20 busiest people in this range.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {report.people.length === 0 ? (
                            <EmptyState
                                icon={<Users className="size-5 text-muted-foreground" />}
                                title="No bookings in this range"
                                description="Try a wider date range or clear the office filters."
                            />
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Person</TableHead>
                                        <TableHead className="text-right">Bookings</TableHead>
                                        <TableHead className="text-right">Seat-days</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {report.people.map((person) => (
                                        <TableRow key={person.id}>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-medium">{person.name}</span>
                                                    <span className="text-xs text-muted-foreground">
                                                        {person.email}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">{person.bookings}</TableCell>
                                            <TableCell className="text-right tabular-nums">{person.seatDays}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
