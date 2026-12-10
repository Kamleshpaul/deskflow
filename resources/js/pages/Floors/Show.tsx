import { Head, Link, router } from '@inertiajs/react';
import { format, parseISO } from 'date-fns';
import { ChevronLeft } from 'lucide-react';

import FloorBooker, { type FloorMapData } from '@/components/floor/FloorBooker';
import AppLayout from '@/layouts/AppLayout';

const RELOAD = ['seats', 'bookings', 'myBooking', 'myBookings', 'favoriteSeatIds'];

export default function FloorShow(map: FloorMapData) {
    const { location, building, floor, date } = map;

    return (
        <AppLayout>
            <Head title={`${floor.name} · Seat map`} />
            <FloorBooker
                map={map}
                reloadOnly={RELOAD}
                onNavigate={(params) =>
                    router.get(`/floors/${floor.id}`, params, { preserveState: true, preserveScroll: true })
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
                        </div>
                        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                            {floor.name}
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
