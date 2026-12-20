import { Head, Link, router } from '@inertiajs/react';
import { format, parseISO } from 'date-fns';
import { ChevronLeft } from 'lucide-react';

import RoomBooker, { type RoomMapData } from '@/components/room/RoomBooker';
import AppLayout from '@/layouts/AppLayout';

const RELOAD = ['seats', 'bookings', 'myBooking', 'myBookings', 'favoriteSeatIds'];

export default function RoomShow(map: RoomMapData) {
    const { location, building, room, date } = map;

    return (
        <AppLayout>
            <Head title={`${room.name} · Seat map`} />
            <RoomBooker
                map={map}
                reloadOnly={RELOAD}
                onNavigate={(params) =>
                    router.get(`/rooms/${room.id}`, params, { preserveState: true, preserveScroll: true })
                }
                title={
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
                            <span>/</span>
                            <span>Floor {room.level}</span>
                        </div>
                        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                            {room.name}
                            <span className="text-base font-normal text-muted-foreground">
                                · {format(parseISO(date), 'EEEE d MMMM')}
                            </span>
                        </h1>
                    </div>
                }
            />
        </AppLayout>
    );
}
