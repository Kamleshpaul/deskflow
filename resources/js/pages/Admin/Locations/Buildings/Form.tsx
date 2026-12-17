import { Head, Link, useForm } from '@inertiajs/react';
import { type FormEvent, useEffect } from 'react';

import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TimezoneInput, { browserTimezone } from '@/components/timezone-input';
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
}

interface Props {
    location: Parent;
    building: BuildingSummary | null;
    /// The location's other buildings' timezone (or the company's) for a new building.
    defaultTimezone: string | null;
}

export default function BuildingForm({ location, building, defaultTimezone }: Props) {
    const root = `/admin/locations/${location.id}/buildings`;
    const editing = building !== null;

    const form = useForm({
        name: building?.name ?? '',
        address: building?.address ?? '',
        timezone: building?.timezone ?? defaultTimezone ?? 'UTC',
    });

    // The first building of a location most likely sits in the admin's own timezone.
    useEffect(() => {
        if (!building && (!defaultTimezone || defaultTimezone === 'UTC')) {
            form.setData('timezone', browserTimezone());
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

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
            <Head title={editing ? 'Edit building' : 'New building'} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={editing ? 'Edit building' : 'New building'}
                    description={editing ? 'Update this building.' : `Add a building to ${location.name}.`}
                    breadcrumbs={[
                        { label: 'Locations', href: '/admin/locations' },
                        { label: location.name, href: root },
                        { label: editing ? building.name : 'New building' },
                    ]}
                />

                <form onSubmit={submit} className="w-full max-w-3xl">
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
                            <div className="grid gap-2">
                                <Label htmlFor="timezone">Timezone</Label>
                                <TimezoneInput
                                    id="timezone"
                                    value={form.data.timezone}
                                    aria-invalid={Boolean(form.errors.timezone)}
                                    onChange={(event) => form.setData('timezone', event.target.value)}
                                    placeholder="Europe/Berlin"
                                />
                                <p className="text-sm text-muted-foreground">
                                    Bookings here start and end in this timezone, so &ldquo;today&rdquo; is always the
                                    building&rsquo;s today.
                                </p>
                                {form.errors.timezone && (
                                    <p className="text-sm text-destructive">{form.errors.timezone}</p>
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
