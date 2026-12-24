import { Head, Link, router } from '@inertiajs/react';
import { Building2, Layers, Pencil, Plus, Trash2 } from 'lucide-react';

import ConfirmDelete from '@/components/admin/ConfirmDelete';
import EmptyState from '@/components/admin/EmptyState';
import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';

interface Parent {
    id: number;
    name: string;
}

interface BuildingSummary {
    id: number;
    name: string;
    address: string | null;
    timezone: string;
    roomCount: number;
}

interface Props {
    location: Parent;
    buildings: BuildingSummary[];
}

export default function BuildingsIndex({ location, buildings }: Props) {
    const root = `/admin/locations/${location.id}`;

    function deleteBuilding(building: BuildingSummary) {
        router.delete(`${root}/buildings/${building.id}`);
    }

    return (
        <AppLayout>
            <Head title={`Buildings in ${location.name}`} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={`Buildings in ${location.name}`}
                    description="Each building groups the rooms of this location."
                    breadcrumbs={[
                        { label: 'Locations', href: '/admin/locations' },
                        { label: location.name, href: `${root}/buildings` },
                        { label: 'Buildings' },
                    ]}
                    actions={
                        <Button asChild>
                            <Link href={`${root}/buildings/create`}>
                                <Plus /> New building
                            </Link>
                        </Button>
                    }
                />

                {buildings.length === 0 ? (
                    <EmptyState
                        icon={<Building2 className="size-5" />}
                        title="No buildings yet"
                        description={`Add the first building to ${location.name} to start creating rooms.`}
                        action={
                            <Button asChild>
                                <Link href={`${root}/buildings/create`}>
                                    <Plus /> New building
                                </Link>
                            </Button>
                        }
                    />
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle>All buildings</CardTitle>
                            <CardDescription>
                                {buildings.length} building{buildings.length === 1 ? '' : 's'} in {location.name}.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Building</TableHead>
                                        <TableHead>Rooms</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {buildings.map((building) => (
                                        <TableRow key={building.id}>
                                            <TableCell>
                                                <div className="flex flex-col gap-1">
                                                    <Link
                                                        href={`${root}/buildings/${building.id}/rooms`}
                                                        className="font-medium hover:text-primary hover:underline"
                                                    >
                                                        {building.name}
                                                    </Link>
                                                    {building.address && (
                                                        <span className="text-sm text-muted-foreground">
                                                            {building.address}
                                                        </span>
                                                    )}
                                                    <span className="text-xs text-muted-foreground">
                                                        {building.timezone}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Link
                                                    href={`${root}/buildings/${building.id}/rooms`}
                                                    className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                                                >
                                                    <Layers className="size-3.5" />
                                                    {building.roomCount} room{building.roomCount === 1 ? '' : 's'}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`${root}/buildings/${building.id}/rooms/create`}>
                                                            <Plus /> Room
                                                        </Link>
                                                    </Button>
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`${root}/buildings/${building.id}/edit`}>
                                                            <Pencil /> Edit
                                                        </Link>
                                                    </Button>
                                                    <ConfirmDelete
                                                        title={`Delete ${building.name}?`}
                                                        description="Its rooms and seats go too. If it still has upcoming bookings, nothing is deleted until you cancel them. Past bookings stay in history and reports. This cannot be undone."
                                                        onConfirm={() => deleteBuilding(building)}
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
