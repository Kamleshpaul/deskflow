import { Link } from '@inertiajs/react';
import { format, parseISO } from 'date-fns';
import { CalendarDays } from 'lucide-react';

import CancelBookingButton from '@/components/bookings/CancelBookingButton';
import Pagination from '@/components/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';
import type { Paginator } from '@/types/pagination';

interface BookingRow {
    id: number;
    date: string;
    status: 'booked' | 'cancelled';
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

export default function MyBookings({ tab, bookings }: Props) {
    const tabs = [
        { value: 'upcoming', label: 'Upcoming' },
        { value: 'past', label: 'Past' },
    ] as const;

    return (
        <AppLayout>
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">My bookings</h1>
                    <p className="text-muted-foreground">Every seat you reserved, upcoming and past.</p>
                </div>

                <div className="flex w-fit items-center gap-1 rounded-lg border p-1">
                    {tabs.map((item) => (
                        <Button key={item.value} asChild variant={tab === item.value ? 'default' : 'ghost'} size="sm">
                            <Link href={`/my-bookings?tab=${item.value}`} preserveScroll>
                                {item.label}
                            </Link>
                        </Button>
                    ))}
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <CalendarDays className="size-4" />
                            {tab === 'upcoming' ? 'Upcoming bookings' : 'Past bookings'}
                        </CardTitle>
                        <CardDescription>{bookings.total} bookings in total.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Seat</TableHead>
                                    <TableHead>Floor</TableHead>
                                    <TableHead>Location</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {bookings.data.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                                            {tab === 'upcoming'
                                                ? 'No upcoming bookings. Find a seat to get started.'
                                                : 'No past bookings yet.'}
                                        </TableCell>
                                    </TableRow>
                                )}
                                {bookings.data.map((booking) => (
                                    <TableRow key={booking.id}>
                                        <TableCell className="font-medium">
                                            {format(parseISO(booking.date), 'EEE d MMM yyyy')}
                                        </TableCell>
                                        <TableCell>{booking.seatLabel}</TableCell>
                                        <TableCell className="text-muted-foreground">{booking.floorName}</TableCell>
                                        <TableCell className="text-muted-foreground">{booking.locationName}</TableCell>
                                        <TableCell>
                                            <Badge variant={booking.status === 'booked' ? 'secondary' : 'outline'}>
                                                {booking.status === 'booked' ? 'Booked' : 'Cancelled'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {booking.canCancel ? (
                                                <CancelBookingButton
                                                    bookingId={booking.id}
                                                    seatLabel={booking.seatLabel}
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

                {tab === 'upcoming' && (
                    <Button asChild className="self-start">
                        <Link href="/book">Book another seat</Link>
                    </Button>
                )}
            </div>
        </AppLayout>
    );
}
