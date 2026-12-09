import { Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';

import Breadcrumbs from '@/components/admin/Breadcrumbs';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout';

interface Parent {
    id: number;
    name: string;
}

interface BuildingSummary {
    id: number;
    name: string;
    address: string | null;
}

interface Props {
    location: Parent;
    building: BuildingSummary | null;
}

export default function BuildingForm({ location, building }: Props) {
    const root = `/admin/locations/${location.id}/buildings`;
    const editing = building !== null;

    const form = useForm({
        name: building?.name ?? '',
        address: building?.address ?? '',
    });

    function submit(event: FormEvent) {
        event.preventDefault();

        if (building) {
            form.put(`${root}/${building.id}`);
        } else {
            form.post(root);
        }
    }

    return (
        <AppLayout>
            <div className="flex w-full max-w-2xl flex-col gap-6">
                <div className="flex flex-col gap-2">
                    <Breadcrumbs
                        items={[
                            { label: 'Locations', href: '/admin/locations' },
                            { label: location.name, href: root },
                            { label: editing ? `Edit ${building.name}` : 'New building' },
                        ]}
                    />
                    <h1 className="text-2xl font-semibold tracking-tight">
                        {editing ? 'Edit building' : 'New building'}
                    </h1>
                    <p className="text-muted-foreground">
                        {editing ? 'Update this building.' : `Add a building to ${location.name}.`}
                    </p>
                </div>

                <form onSubmit={submit}>
                    <Card>
                        <CardHeader>
                            <CardTitle>Building details</CardTitle>
                            <CardDescription>Floors and seats live inside a building.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Name</Label>
                                <Input
                                    id="name"
                                    value={form.data.name}
                                    onChange={(event) => form.setData('name', event.target.value)}
                                    placeholder="HQ Tower"
                                />
                                {form.errors.name && <p className="text-sm text-destructive">{form.errors.name}</p>}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="address">Address (optional)</Label>
                                <Input
                                    id="address"
                                    value={form.data.address}
                                    onChange={(event) => form.setData('address', event.target.value)}
                                    placeholder="Friedrichstraße 1, 10117 Berlin"
                                />
                                {form.errors.address && (
                                    <p className="text-sm text-destructive">{form.errors.address}</p>
                                )}
                            </div>
                        </CardContent>
                        <CardFooter className="gap-2">
                            <Button type="submit" disabled={form.processing}>
                                {editing ? 'Save building' : 'Create building'}
                            </Button>
                            <Button asChild type="button" variant="outline">
                                <Link href={root}>Cancel</Link>
                            </Button>
                        </CardFooter>
                    </Card>
                </form>
            </div>
        </AppLayout>
    );
}
