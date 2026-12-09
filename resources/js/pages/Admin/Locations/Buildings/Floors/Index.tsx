import { Link, router } from '@inertiajs/react';
import { Image as ImageIcon, Layers, LayoutGrid, Pencil, Plus, Trash2 } from 'lucide-react';

import Breadcrumbs from '@/components/admin/Breadcrumbs';
import ConfirmDelete from '@/components/admin/ConfirmDelete';
import EmptyState from '@/components/admin/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';

interface Parent {
    id: number;
    name: string;
}

interface FloorSummary {
    id: number;
    name: string;
    level: number;
    seatCount: number;
    hasPlan: boolean;
}

interface Props {
    location: Parent;
    building: Parent;
    floors: FloorSummary[];
}

export default function FloorsIndex({ location, building, floors }: Props) {
    const root = `/admin/locations/${location.id}/buildings/${building.id}/floors`;

    function deleteFloor(floor: FloorSummary) {
        router.delete(`${root}/${floor.id}`);
    }

    return (
        <AppLayout>
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-2">
                        <Breadcrumbs
                            items={[
                                { label: 'Locations', href: '/admin/locations' },
                                { label: location.name, href: `/admin/locations/${location.id}/buildings` },
                                { label: building.name, href: root },
                                { label: 'Floors' },
                            ]}
                        />
                        <h1 className="text-2xl font-semibold tracking-tight">Floors in {building.name}</h1>
                        <p className="text-muted-foreground">Upload a floor plan and lay out seats on each floor.</p>
                    </div>
                    <Button asChild>
                        <Link href={`${root}/create`}>
                            <Plus /> New floor
                        </Link>
                    </Button>
                </div>

                {floors.length === 0 ? (
                    <EmptyState
                        icon={<Layers className="size-5" />}
                        title="No floors yet"
                        description={`Add the first floor to ${building.name}. You can upload a floor plan and place seats after that.`}
                        action={
                            <Button asChild>
                                <Link href={`${root}/create`}>
                                    <Plus /> New floor
                                </Link>
                            </Button>
                        }
                    />
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle>All floors</CardTitle>
                            <CardDescription>
                                {floors.length} floor{floors.length === 1 ? '' : 's'} in {building.name}.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Floor</TableHead>
                                        <TableHead>Level</TableHead>
                                        <TableHead>Seats</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {floors.map((floor) => (
                                        <TableRow key={floor.id}>
                                            <TableCell>
                                                <div className="flex flex-col gap-1">
                                                    <Link
                                                        href={`/admin/floors/${floor.id}/seats`}
                                                        className="inline-flex items-center gap-1.5 font-medium hover:underline"
                                                    >
                                                        <Layers className="size-3.5" />
                                                        {floor.name}
                                                    </Link>
                                                    {floor.hasPlan ? (
                                                        <Badge variant="secondary" className="w-fit">
                                                            <ImageIcon className="size-3" /> Floor plan
                                                        </Badge>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">
                                                            No floor plan uploaded
                                                        </span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-muted-foreground">{floor.level}</TableCell>
                                            <TableCell className="text-muted-foreground">{floor.seatCount}</TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`/admin/floors/${floor.id}/seats`}>
                                                            <LayoutGrid /> Builder
                                                        </Link>
                                                    </Button>
                                                    <Button asChild variant="ghost" size="sm">
                                                        <Link href={`${root}/${floor.id}/edit`}>
                                                            <Pencil /> Edit
                                                        </Link>
                                                    </Button>
                                                    <ConfirmDelete
                                                        title={`Delete ${floor.name}?`}
                                                        description="This also deletes its seats and their bookings. This cannot be undone."
                                                        onConfirm={() => deleteFloor(floor)}
                                                    >
                                                        <Button variant="ghost" size="sm" className="text-destructive">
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
