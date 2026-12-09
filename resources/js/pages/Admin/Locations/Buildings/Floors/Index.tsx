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
            <Head title={`Floors in ${building.name}`} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={`Floors in ${building.name}`}
                    description="Upload a floor plan and lay out seats on each floor."
                    breadcrumbs={[
                        { label: 'Locations', href: '/admin/locations' },
                        { label: location.name, href: `/admin/locations/${location.id}/buildings` },
                        { label: building.name, href: root },
                        { label: 'Floors' },
                    ]}
                    actions={
                        <Button asChild>
                            <Link href={`${root}/create`}>
                                <Plus /> New floor
                            </Link>
                        </Button>
                    }
                />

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
                                                        className="inline-flex items-center gap-1.5 font-medium hover:text-primary hover:underline"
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
