import { Head, Link, router } from '@inertiajs/react';
import { Image as ImageIcon, Layers, LayoutGrid, Pencil, Plus, Trash2 } from 'lucide-react';

import ConfirmDelete from '@/components/admin/ConfirmDelete';
import EmptyState from '@/components/admin/EmptyState';
import PageHeader from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';

interface Parent {
    id: number;
    name: string;
}

interface RoomSummary {
    id: number;
    name: string;
    level: number;
    seatCount: number;
    hasPlan: boolean;
}

interface Props {
    location: Parent;
    building: Parent;
    rooms: RoomSummary[];
}

export default function RoomsIndex({ location, building, rooms }: Props) {
    const root = `/admin/locations/${location.id}/buildings/${building.id}/rooms`;

    function deleteRoom(room: RoomSummary) {
        router.delete(`${root}/${room.id}`);
    }

    return (
        <AppLayout>
            <Head title={`Rooms in ${building.name}`} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={`Rooms in ${building.name}`}
                    description="Upload a room plan and lay out the seats in each room."
                    breadcrumbs={[
                        { label: 'Locations', href: '/admin/locations' },
                        { label: location.name, href: `/admin/locations/${location.id}/buildings` },
                        { label: building.name, href: root },
                        { label: 'Rooms' },
                    ]}
                    actions={
                        <Button asChild>
                            <Link href={`${root}/create`}>
                                <Plus /> New room
                            </Link>
                        </Button>
                    }
                />

                {rooms.length === 0 ? (
                    <EmptyState
                        icon={<Layers className="size-5" />}
                        title="No rooms yet"
                        description={`Add the first room to ${building.name}. You can upload a room plan and place seats after that.`}
                        action={
                            <Button asChild>
                                <Link href={`${root}/create`}>
                                    <Plus /> New room
                                </Link>
                            </Button>
                        }
                    />
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle>All rooms</CardTitle>
                            <CardDescription>
                                {rooms.length} room{rooms.length === 1 ? '' : 's'} in {building.name}.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Room</TableHead>
                                        <TableHead>Floor</TableHead>
                                        <TableHead>Seats</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {rooms.map((room) => (
                                        <TableRow key={room.id}>
                                            <TableCell>
                                                <div className="flex flex-col gap-1">
                                                    <Link
                                                        href={`/admin/rooms/${room.id}/seats`}
                                                        className="inline-flex items-center gap-1.5 font-medium hover:text-primary hover:underline"
                                                    >
                                                        <Layers className="size-3.5" />
                                                        {room.name}
                                                    </Link>
                                                    {room.hasPlan ? (
                                                        <Badge variant="secondary" className="w-fit">
                                                            <ImageIcon className="size-3" /> Room plan
                                                        </Badge>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">
                                                            No room plan uploaded
                                                        </span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">{room.level}</TableCell>
                                            <TableCell className="text-muted-foreground">{room.seatCount}</TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`/admin/rooms/${room.id}/seats`}>
                                                            <LayoutGrid /> Builder
                                                        </Link>
                                                    </Button>
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`${root}/${room.id}/edit`}>
                                                            <Pencil /> Edit
                                                        </Link>
                                                    </Button>
                                                    <ConfirmDelete
                                                        title={`Delete ${room.name}?`}
                                                        description="Its seats go too. If it still has upcoming bookings, nothing is deleted until you cancel them. Past bookings stay in history and reports. This cannot be undone."
                                                        onConfirm={() => deleteRoom(room)}
                                                    >
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                        >
                                                            <Trash2 /> Delete
                                                        </Button>
                                                    </ConfirmDelete>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                )}
            </div>
        </AppLayout>
    );
}
