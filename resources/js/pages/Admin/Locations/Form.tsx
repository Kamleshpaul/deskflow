import { Head, Link, useForm } from '@inertiajs/react';
import { type FormEvent, useEffect } from 'react';

import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TimezoneInput, { browserTimezone } from '@/components/timezone-input';
import AppLayout from '@/layouts/AppLayout';

interface LocationSummary {
    id: number;
    name: string;
    address: string | null;
    timezone: string;
}

interface Props {
    location: LocationSummary | null;
}

export default function LocationForm({ location }: Props) {
    const editing = location !== null;

    const form = useForm({
        name: location?.name ?? '',
        address: location?.address ?? '',
        timezone: location?.timezone ?? 'UTC',
    });

    // A new office most likely sits in the admin's own timezone; set it after hydration.
    useEffect(() => {
        if (!location) {
            form.setData('timezone', browserTimezone());
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function submit(event: FormEvent) {
        event.preventDefault();

        if (location) {
            form.put(`/admin/locations/${location.id}`);
        } else {
            form.post(`/admin/locations`);
        }
    }

    return (
        <AppLayout>
            <Head title={editing ? 'Edit location' : 'New location'} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={editing ? 'Edit location' : 'New location'}
                    description="A location is an office, like Berlin or London. It groups buildings and floors."
                    breadcrumbs={[
                        { label: 'Locations', href: `/admin/locations` },
                        { label: editing ? location.name : 'New location' },
                    ]}
                />

                <form onSubmit={submit} className="w-full max-w-3xl">
                    <Card>
                        <CardHeader>
                            <CardTitle>Location details</CardTitle>
                            <CardDescription>Shown in the sidebar and used for booking dates.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Name</Label>
                                <Input
                                    id="name"
                                    value={form.data.name}
                                    onChange={(event) => form.setData('name', event.target.value)}
                                    placeholder="Berlin"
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
                                    onChange={(event) => form.setData('timezone', event.target.value)}
                                    placeholder="Europe/Berlin"
                                />
                                {form.errors.timezone && (
                                    <p className="text-sm text-destructive">{form.errors.timezone}</p>
                                )}
                            </div>
                        </CardContent>
                        <CardFooter className="gap-2">
                            <Button type="submit" disabled={form.processing}>
                                {editing ? 'Save location' : 'Create location'}
                            </Button>
                            <Button asChild type="button" variant="outline">
                                <Link href={`/admin/locations`}>Cancel</Link>
                            </Button>
                        </CardFooter>
                    </Card>
                </form>
            </div>
        </AppLayout>
    );
}
