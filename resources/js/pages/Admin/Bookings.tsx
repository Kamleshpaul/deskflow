import { Head, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { format, parseISO } from 'date-fns';
import { Filter, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import CancelBookingButton from '@/components/bookings/CancelBookingButton';
import PageHeader from '@/components/page-header';
import Pagination from '@/components/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCompanyChannel } from '@/hooks/use-company-channel';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';
import type { Paginator } from '@/types/pagination';

interface AdminBookingRow {
    id: number;
    date: string;
    status: 'booked' | 'cancelled';
    createdAt: string;
    user: { id: number; name: string; email: string };
    seat: { id: number; label: string };
    floor: { id: number; name: string } | null;
    location: { id: number; name: string } | null;
}

interface Option {
    id: number;
    name: string;
}

interface FloorOption extends Option {
    locationId: number | null;
}

interface Filters {
    from: string | null;
    to: string | null;
    locationId: number | null;
    floorId: number | null;
    user: string | null;
}

interface Props {
    bookings: Paginator<AdminBookingRow>;
    locations: Option[];
    floors: FloorOption[];
    filters: Filters;
}

const ALL = 'all';

export default function AdminBookings({ bookings, locations, floors, filters }: Props) {
    const { currentCompany } = usePage<SharedProps>().props;
    const companyId = currentCompany?.id ?? 0;

    const [from, setFrom] = useState(filters.from ?? '');
    const [to, setTo] = useState(filters.to ?? '');
    const [locationId, setLocationId] = useState(filters.locationId ? String(filters.locationId) : ALL);
    const [floorId, setFloorId] = useState(filters.floorId ? String(filters.floorId) : ALL);
    const [user, setUser] = useState(filters.user ?? '');

    const reloadTimer = useRef<number | null>(null);
    const connection = useConnectionStatus();

    useEffect(() => {
        setFrom(filters.from ?? '');
        setTo(filters.to ?? '');
        setLocationId(filters.locationId ? String(filters.locationId) : ALL);
        setFloorId(filters.floorId ? String(filters.floorId) : ALL);
        setUser(filters.user ?? '');
    }, [filters]);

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
            router.reload({ only: ['bookings'] });
        }, 1000);
    }, []);

    useCompanyChannel(companyId, {
        BookingCreated: scheduleReload,
        BookingCancelled: scheduleReload,
        SeatLayoutUpdated: scheduleReload,
    });

    const visibleFloors =
        locationId === ALL ? floors : floors.filter((floor) => String(floor.locationId) === locationId);

    function apply() {
        const params: Record<string, string> = {};
        if (from) params.from = from;
        if (to) params.to = to;
        if (locationId !== ALL) params.location_id = locationId;
        if (floorId !== ALL) params.floor_id = floorId;
        if (user.trim()) params.user = user.trim();

        router.get('/admin/bookings', params, { preserveState: true, preserveScroll: true });
    }

    function reset() {
        setFrom('');
        setTo('');
        setLocationId(ALL);
        setFloorId(ALL);
        setUser('');
        router.get('/admin/bookings', {}, { preserveState: true, preserveScroll: true });
    }

    const connectionClass =
        connection === 'connected'
            ? 'bg-success'
            : connection === 'failed' || connection === 'disconnected'
              ? 'bg-destructive'
              : 'animate-pulse bg-warning';

    return (
        <AppLayout>
            <Head title="Bookings" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Bookings"
                    description={`Every booking in ${currentCompany?.name ?? 'your company'}. Admins can cancel anyone's booking.`}
                    actions={
                        <span
                            className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs text-muted-foreground"
                            title={`Realtime: ${connection}`}
                        >
                            <span className={`inline-block size-2 rounded-full ${connectionClass}`} />
                            {connection === 'connected' ? 'Live' : connection}
                        </span>
                    }
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Filter className="size-4" /> Filters
                        </CardTitle>
                        <CardDescription>Narrow by date range, office, floor or person.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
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
                                        setFloorId(ALL);
                                    }}
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ALL}>All locations</SelectItem>
                                        {locations.map((location) => (
                                            <SelectItem key={location.id} value={String(location.id)}>
                                                {location.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Floor</Label>
                                <Select value={floorId} onValueChange={setFloorId}>
                                    <SelectTrigger>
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
                            <div className="grid gap-1.5">
                                <Label htmlFor="user">Person</Label>
                                <Input
                                    id="user"
                                    value={user}
                                    placeholder="Name or email"
                                    onChange={(event) => setUser(event.target.value)}
                                    onKeyDown={(event) => event.key === 'Enter' && apply()}
                                />
                            </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                            <Button size="sm" onClick={apply}>
                                Apply filters
                            </Button>
                            <Button size="sm" variant="ghost" onClick={reset}>
                                <RotateCcw /> Reset
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>All bookings</CardTitle>
                        <CardDescription>{bookings.total} matching bookings.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Person</TableHead>
                                    <TableHead>Seat</TableHead>
                                    <TableHead>Floor</TableHead>
                                    <TableHead>Location</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead>Booked</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {bookings.data.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                                            No bookings match these filters.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {bookings.data.map((booking) => (
                                    <TableRow key={booking.id}>
                                        <TableCell className="font-medium">
                                            {format(parseISO(booking.date), 'EEE d MMM yyyy')}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex flex-col">
                                                <span>{booking.user.name}</span>
                                                <span className="text-xs text-muted-foreground">
                                                    {booking.user.email}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell>{booking.seat.label}</TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {booking.floor?.name ?? '—'}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {booking.location?.name ?? '—'}
                                        </TableCell>
                                        <TableCell>
                                            <Badge
                                                variant="outline"
                                                className={
                                                    booking.status === 'booked'
                                                        ? 'border-success/25 bg-success/10 text-success'
                                                        : 'border-destructive/25 bg-destructive/10 text-destructive'
                                                }
                                            >
                                                {booking.status === 'booked' ? 'Booked' : 'Cancelled'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {format(parseISO(booking.createdAt), 'd MMM HH:mm')}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {booking.status === 'booked' ? (
                                                <CancelBookingButton
                                                    bookingId={booking.id}
                                                    seatLabel={booking.seat.label}
                                                    date={format(parseISO(booking.date), 'EEE d MMM')}
                                                />
                                            ) : (
                                                <span className="text-xs text-muted-foreground">—</span>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        <Pagination links={bookings.links} />
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
