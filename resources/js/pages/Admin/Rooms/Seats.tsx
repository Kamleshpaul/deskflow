import { Head, Link, router, usePage } from '@inertiajs/react';
import { AlertTriangle, Image as ImageIcon, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import Breadcrumbs from '@/components/admin/Breadcrumbs';
import SeatBuilder from '@/components/room/SeatBuilder';
import { Button } from '@/components/ui/button';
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
    // The layout being edited. A refused save sends newer props, and those must not replace the
    // admin's unsaved work until they ask for them.
    const [opened, setOpened] = useState({ version: layoutVersion, seats });
    const [errorsHidden, setErrorsHidden] = useState(false);
    const shownErrors = errorsHidden ? [] : Object.entries(errors ?? {});
    const changedElsewhere = shownErrors.some(([field]) => field === 'layout_version');

    function loadLatest() {
        setOpened({ version: layoutVersion, seats });
        setErrorsHidden(true);
    }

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
                { seats, layout_version: opened.version },
                {
                    preserveScroll: true,
                    onStart: () => setErrorsHidden(false),
                    onSuccess: (page) => {
                        const saved = page.props as unknown as Props;
                        setOpened({ version: saved.layoutVersion, seats: saved.seats });
                        resolve(true);
                    },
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

                {shownErrors.length > 0 && (
                    <Card className="border-destructive/40">
                        <CardContent className="flex flex-col gap-2">
                            <div className="flex items-center gap-2 font-medium text-destructive">
                                <AlertTriangle className="size-4" /> The layout was not saved
                            </div>
                            {changedElsewhere ? (
                                <>
                                    <p className="text-sm text-muted-foreground">
                                        Someone else changed this layout after you opened it. Your changes are still
                                        below, but saving them would undo theirs. Load the latest layout, then make your
                                        changes again.
                                    </p>
                                    <Button variant="outline" size="sm" className="self-start" onClick={loadLatest}>
                                        <RefreshCw /> Load the latest layout
                                    </Button>
                                </>
                            ) : (
                                shownErrors.map(([field, message]) => (
                                    <p key={field} className="text-sm text-destructive">
                                        <span className="font-mono text-xs">{field}</span> {message}
                                    </p>
                                ))
                            )}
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
                    key={opened.version}
                    initialSeats={opened.seats}
                    planUrl={planUrl ?? undefined}
                    planWidth={room.planWidth}
                    planHeight={room.planHeight}
                    onSave={save}
                />
            </div>
        </AppLayout>
    );
}
