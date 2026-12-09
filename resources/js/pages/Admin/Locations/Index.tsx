import { Head, Link, router } from '@inertiajs/react';
import { Building2, Layers, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';

import ConfirmDelete from '@/components/admin/ConfirmDelete';
import EmptyState from '@/components/admin/EmptyState';
import PageHeader from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';

interface FloorSummary {
    id: number;
    name: string;
    level: number;
    seatCount: number;
    hasPlan: boolean;
}

interface BuildingSummary {
    id: number;
    name: string;
    address: string | null;
    floors: FloorSummary[];
}

interface LocationSummary {
    id: number;
    name: string;
    address: string | null;
    timezone: string;
    buildings: BuildingSummary[];
}

interface Props {
    locations: LocationSummary[];
}

export default function LocationsIndex({ locations }: Props) {
    function deleteLocation(location: LocationSummary) {
        router.delete(`/admin/locations/${location.id}`);
    }

    return (
        <AppLayout>
            <Head title="Locations" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Locations"
                    description="Offices, their buildings and floors. Each floor holds the seats people book."
                    breadcrumbs={[{ label: 'Locations' }]}
                    actions={
                        <Button asChild>
                            <Link href={`/admin/locations/create`}>
                                <Plus /> New location
                            </Link>
                        </Button>
                    }
                />

                {locations.length === 0 ? (
                    <EmptyState
                        icon={<MapPin className="size-5" />}
                        title="No locations yet"
                        description="Add your first office location to start laying out buildings, floors and seats."
                        action={
                            <Button asChild>
                                <Link href={`/admin/locations/create`}>
                                    <Plus /> New location
                                </Link>
                            </Button>
                        }
                    />
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle>All locations</CardTitle>
                            <CardDescription>
                                {locations.length} location{locations.length === 1 ? '' : 's'} in this company.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Location</TableHead>
                                        <TableHead>Buildings &amp; floors</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {locations.map((location) => (
                                        <TableRow key={location.id}>
                                            <TableCell className="align-top">
                                                <div className="flex flex-col gap-1">
                                                    <Link
                                                        href={`/admin/locations/${location.id}/buildings`}
                                                        className="font-medium hover:text-primary hover:underline"
                                                    >
                                                        {location.name}
                                                    </Link>
                                                    {location.address && (
                                                        <span className="text-sm text-muted-foreground">
                                                            {location.address}
                                                        </span>
                                                    )}
                                                    <span className="text-xs text-muted-foreground">
                                                        {location.timezone}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="align-top">
                                                {location.buildings.length === 0 ? (
                                                    <span className="text-sm text-muted-foreground">
                                                        No buildings yet.
                                                    </span>
                                                ) : (
                                                    <div className="flex flex-col gap-2">
                                                        {location.buildings.map((building) => (
                                                            <div key={building.id} className="rounded-lg border p-3">
                                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                                    <Link
                                                                        href={`/admin/locations/${location.id}/buildings/${building.id}/floors`}
                                                                        className="inline-flex items-center gap-1.5 text-sm font-medium hover:text-primary hover:underline"
                                                                    >
                                                                        <Building2 className="size-3.5" />
                                                                        {building.name}
                                                                    </Link>
                                                                    <span className="text-xs text-muted-foreground">
                                                                        {building.floors.length} floor
                                                                        {building.floors.length === 1 ? '' : 's'}
                                                                    </span>
                                                                </div>
                                                                <div className="mt-2 flex flex-wrap gap-1.5">
                                                                    {building.floors.length === 0 && (
                                                                        <span className="text-xs text-muted-foreground">
                                                                            No floors yet.
                                                                        </span>
                                                                    )}
                                                                    {building.floors.map((floor) => (
                                                                        <Link
                                                                            key={floor.id}
                                                                            href={`/admin/floors/${floor.id}/seats`}
                                                                            className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs transition hover:bg-muted"
                                                                        >
                                                                            <Layers className="size-3" />
                                                                            {floor.name}
                                                                            <span className="text-muted-foreground">
                                                                                · {floor.seatCount} seats
                                                                            </span>
                                                                            {floor.hasPlan && (
                                                                                <Badge
                                                                                    variant="secondary"
                                                                                    className="ml-1 px-1 py-0 text-[10px]"
                                                                                >
                                                                                    plan
                                                                                </Badge>
                                                                            )}
                                                                        </Link>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="align-top text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`/admin/locations/${location.id}/buildings/create`}>
                                                            <Plus /> Building
                                                        </Link>
                                                    </Button>
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`/admin/locations/${location.id}/edit`}>
                                                            <Pencil /> Edit
                                                        </Link>
                                                    </Button>
                                                    <ConfirmDelete
                                                        title={`Delete ${location.name}?`}
                                                        description="This also deletes its buildings, floors, seats and their bookings. This cannot be undone."
                                                        onConfirm={() => deleteLocation(location)}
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
