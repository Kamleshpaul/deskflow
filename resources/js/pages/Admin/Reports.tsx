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

import EmptyState from '@/components/admin/EmptyState';
import PageHeader from '@/components/page-header';
import OccupancyOverTime from '@/components/reports/OccupancyOverTime';
import type { DailyPoint } from '@/components/reports/OccupancyOverTime';
import WeekdayPattern from '@/components/reports/WeekdayPattern';
import type { WeekdayPoint } from '@/components/reports/WeekdayPattern';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { Input } from '@/components/ui/input';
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

interface FloorOption extends Option {
    buildingId: number;
    locationId: number | null;
}

interface Filters {
    from: string;
    to: string;
    locationId: number | null;
    buildingId: number | null;
    floorId: number | null;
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

interface FloorRow {
    id: number;
    name: string;
    buildingName: string;
    locationName: string;
    activeSeats: number;
    bookings: number;
    seatDays: number;
    occupancy: number;
}

interface SeatRow {
    id: number;
    label: string;
    floorName: string;
    buildingName: string;
    locationName: string;
    active: boolean;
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
        floors: FloorOption[];
    };
    report: {
        summary: Summary;
        daily: DailyPoint[];
        bucket: 'day' | 'week';
        weekdayPattern: WeekdayPoint[];
        floors: FloorRow[];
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
    function href(type: 'daily' | 'floors' | 'seats' | 'people'): string {
        const params = new URLSearchParams({ from: filters.from, to: filters.to, type });
        if (filters.locationId) params.set('location_id', String(filters.locationId));
        if (filters.buildingId) params.set('building_id', String(filters.buildingId));
        if (filters.floorId) params.set('floor_id', String(filters.floorId));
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
                        ['floors', 'By floor'],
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

export default function Reports({ today, filters, options, report }: Props) {
    const [from, setFrom] = useState(filters.from);
    const [to, setTo] = useState(filters.to);
    const [locationId, setLocationId] = useState(filters.locationId ? String(filters.locationId) : ALL);
    const [buildingId, setBuildingId] = useState(filters.buildingId ? String(filters.buildingId) : ALL);
    const [floorId, setFloorId] = useState(filters.floorId ? String(filters.floorId) : ALL);
    const [weekdaysOnly, setWeekdaysOnly] = useState(filters.weekdaysOnly);

    useEffect(() => {
        setFrom(filters.from);
        setTo(filters.to);
        setLocationId(filters.locationId ? String(filters.locationId) : ALL);
        setBuildingId(filters.buildingId ? String(filters.buildingId) : ALL);
        setFloorId(filters.floorId ? String(filters.floorId) : ALL);
        setWeekdaysOnly(filters.weekdaysOnly);
    }, [filters]);

    const { summary } = report;

    function params(): Record<string, string> {
        const values: Record<string, string> = {};
        if (from) values.from = from;
        if (to) values.to = to;
        if (locationId !== ALL) values.location_id = locationId;
        if (buildingId !== ALL) values.building_id = buildingId;
        if (floorId !== ALL) values.floor_id = floorId;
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
    const visibleFloors = options.floors.filter(
        (floor) =>
            (buildingId === ALL || String(floor.buildingId) === buildingId) &&
            (locationId === ALL || String(floor.locationId) === locationId),
    );

    const tiles = [
        {
            label: 'Average occupancy',
            value: `${summary.averageOccupancy}%`,
            hint: `${summary.seatDays} seat-days over ${summary.activeSeats} seats × ${summary.includedDays} days`,
            icon: TrendingUp,
            tone: 'bg-primary/10 text-primary',
        },
        {
            label: 'Peak day',
            value: summary.peak ? `${summary.peak.occupancy}%` : '–',
            hint: summary.peak ? format(parseISO(summary.peak.date), 'EEE d MMM yyyy') : 'No days in range',
            icon: CalendarRange,
            tone: 'bg-info/10 text-info',
        },
        {
            label: 'Seat-days booked',
            value: number(summary.seatDays),
            hint: `${number(summary.bookings)} bookings`,
            icon: Armchair,
            tone: 'bg-success/10 text-success',
        },
        {
            label: 'Unique people',
            value: number(summary.uniquePeople),
            hint: 'Distinct bookers in range',
            icon: Users,
            tone: 'bg-seat-mine/15 text-seat-mine',
        },
        {
            label: 'Cancellation rate',
            value: `${summary.cancellationRate}%`,
            hint: `${number(summary.cancellations)} cancelled`,
            icon: XCircle,
            tone: 'bg-destructive/10 text-destructive',
        },
        {
            label: 'Avg bookings / person',
            value: summary.averageBookingsPerPerson,
            hint: `${number(summary.bookings)} booked by ${number(summary.uniquePeople)}`,
            icon: UserRound,
            tone: 'bg-warning/15 text-warning-foreground dark:text-warning',
        },
    ];

    return (
        <AppLayout>
            <Head title="Reports" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Utilization reports"
                    description="How full your office is across a date range. Occupancy divides booked seat-days by today's active seats on the selected floors, so a seat added mid-range counts for every day."
                    actions={<ExportMenu filters={filters} />}
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Filter className="size-4" /> Filters
                        </CardTitle>
                        <CardDescription>
                            Presets count back from today in the company's timezone. Ranges are limited to 366 days.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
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
                                <Input
                                    id="from"
                                    type="date"
                                    value={from}
                                    max={to || undefined}
                                    onChange={(event) => setFrom(event.target.value)}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="to">To</Label>
                                <Input
                                    id="to"
                                    type="date"
                                    value={to}
                                    min={from || undefined}
                                    onChange={(event) => setTo(event.target.value)}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Location</Label>
                                <Select
                                    value={locationId}
                                    onValueChange={(value) => {
                                        setLocationId(value);
                                        setBuildingId(ALL);
                                        setFloorId(ALL);
                                    }}
                                >
                                    <SelectTrigger className="w-full">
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
                                <Label>Building</Label>
                                <Select
                                    value={buildingId}
                                    onValueChange={(value) => {
                                        setBuildingId(value);
                                        setFloorId(ALL);
                                    }}
                                >
                                    <SelectTrigger className="w-full">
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
                                <Label>Floor</Label>
                                <Select value={floorId} onValueChange={setFloorId}>
                                    <SelectTrigger className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ALL}>All floors</SelectItem>
                                        {visibleFloors.map((floor) => (
                                            <SelectItem key={floor.id} value={String(floor.id)}>
                                                {floor.name}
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
                        <Card key={tile.label} className="h-full">
                            <CardContent className="flex h-full flex-col gap-3">
                                <div className="flex items-center gap-2">
                                    <span
                                        className={`flex size-8 shrink-0 items-center justify-center rounded-full ${tile.tone}`}
                                    >
                                        <tile.icon className="size-4" />
                                    </span>
                                    <CardDescription>{tile.label}</CardDescription>
                                </div>
                                <div className="mt-auto">
                                    <p className="text-3xl font-semibold tabular-nums">{tile.value}</p>
                                    <p className="text-xs text-muted-foreground">{tile.hint}</p>
                                </div>
                            </CardContent>
                        </Card>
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
                        <CardTitle>Occupancy by floor</CardTitle>
                        <CardDescription>
                            Seat-days booked against each floor's active seats × {summary.includedDays} days.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {report.floors.length === 0 ? (
                            <p className="py-6 text-sm text-muted-foreground">
                                No floors match these filters. Add floors and seats first.
                            </p>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Floor</TableHead>
                                        <TableHead className="text-right">Active seats</TableHead>
                                        <TableHead className="text-right">Bookings</TableHead>
                                        <TableHead className="text-right">Seat-days</TableHead>
                                        <TableHead>Occupancy</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {report.floors.map((floor) => (
                                        <TableRow key={floor.id}>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-medium">{floor.name}</span>
                                                    <span className="text-xs text-muted-foreground">
                                                        {floor.buildingName} · {floor.locationName}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {floor.activeSeats}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">{floor.bookings}</TableCell>
                                            <TableCell className="text-right tabular-nums">{floor.seatDays}</TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <span className="w-12 text-right text-xs tabular-nums">
                                                        {floor.occupancy}%
                                                    </span>
                                                    <div
                                                        className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"
                                                        aria-hidden
                                                    >
                                                        <div
                                                            className="h-full rounded-full bg-primary"
                                                            style={{ width: `${Math.min(floor.occupancy, 100)}%` }}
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
                                                    {seat.floorName} · {seat.locationName}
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
                                                {seat.floorName} · {seat.locationName}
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
