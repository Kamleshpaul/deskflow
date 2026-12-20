import { Head, Link, router, usePage } from '@inertiajs/react';
import { AlertTriangle, Image as ImageIcon } from 'lucide-react';

import Breadcrumbs from '@/components/admin/Breadcrumbs';
import SeatBuilder from '@/components/room/SeatBuilder';
import { Card, CardContent } from '@/components/ui/card';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';
import type { Seat } from '@/types/room';

interface Parent {
    id: number;
    name: string;
}

interface RoomSummary {
    id: number;
    name: string;
    planWidth: number;
    planHeight: number;
}

interface Props {
    location: Parent;
    building: Parent;
    room: RoomSummary;
    planUrl: string | null;
    seats: Seat[];
    layoutVersion: string;
}

type PageProps = SharedProps & { errors?: Record<string, string> };

export default function Seats({ location, building, room, planUrl, seats, layoutVersion }: Props) {
    const { errors } = usePage<PageProps>().props;
    const root = `/admin/locations/${location.id}/buildings/${building.id}/rooms`;
    const errorMessages = Object.values(errors ?? {});

    function save(nextSeats: Seat[]): Promise<boolean> {
        const seats = nextSeats.map((seat) => ({
            id: seat.id,
            label: seat.label,
            kind: seat.kind,
            x: seat.x,
            y: seat.y,
            w: seat.w,
            h: seat.h,
            rotation: seat.rotation,
            amenities: seat.amenities,
            is_active: seat.is_active,
        }));

        return new Promise((resolve) => {
            router.put(
                `/admin/rooms/${room.id}/seats`,
                { seats },
                {
                    preserveScroll: true,
                    onSuccess: () => resolve(true),
                    onError: () => resolve(false),
                    onFinish: () => resolve(false),
                },
            );
        });
    }

    return (
        <AppLayout>
            <Head title="Seat layout" />
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-2">
                        <Breadcrumbs
                            items={[
                                { label: 'Locations', href: '/admin/locations' },
                                { label: location.name, href: `/admin/locations/${location.id}/buildings` },
                                { label: building.name, href: root },
                                { label: room.name, href: `${root}/${room.id}/edit` },
                                { label: 'Seats' },
                            ]}
                        />
                        <h1 className="text-2xl font-semibold tracking-tight">{room.name} seat layout</h1>
                        <p className="text-muted-foreground">
                            Place, move and label seats on the room plan, then save the layout.
                        </p>
                    </div>
                </div>

                {errorMessages.length > 0 && (
                    <Card className="border-destructive/40">
                        <CardContent className="flex flex-col gap-2">
                            <div className="flex items-center gap-2 font-medium text-destructive">
                                <AlertTriangle className="size-4" /> The layout was not saved
                            </div>
                            {Object.entries(errors ?? {}).map(([field, message]) => (
                                <p key={field} className="text-sm text-destructive">
                                    <span className="font-mono text-xs">{field}</span> {message}
                                </p>
                            ))}
                        </CardContent>
                    </Card>
                )}

                {!planUrl && (
                    <Card>
                        <CardContent className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            <ImageIcon className="size-4" />
                            No room plan uploaded yet. Seats still work on the grid, or
                            <Link
                                href={`${root}/${room.id}/edit`}
                                className="font-medium text-foreground hover:underline"
                            >
                                upload a plan
                            </Link>
                            .
                        </CardContent>
                    </Card>
                )}

                <SeatBuilder
                    key={layoutVersion}
                    initialSeats={seats}
                    planUrl={planUrl ?? undefined}
                    planWidth={room.planWidth}
                    planHeight={room.planHeight}
                    onSave={save}
                />
            </div>
        </AppLayout>
    );
}
