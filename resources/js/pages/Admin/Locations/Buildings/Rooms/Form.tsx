import { Head, Link, useForm } from '@inertiajs/react';
import { Image as ImageIcon, Upload } from 'lucide-react';
import type { ChangeEvent, FormEvent } from 'react';

import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout';

interface Parent {
    id: number;
    name: string;
}

interface RoomSummary {
    id: number;
    name: string;
    level: number;
    planWidth: number;
    planHeight: number;
    hasPlan: boolean;
}

interface Props {
    location: Parent;
    building: Parent;
    room: RoomSummary | null;
    planUrl: string | null;
}

export default function RoomForm({ location, building, room, planUrl }: Props) {
    const root = `/admin/locations/${location.id}/buildings/${building.id}/rooms`;
    const editing = room !== null;

    const form = useForm({
        name: room?.name ?? '',
        level: room?.level ?? 0,
    });

    const planForm = useForm({
        plan: null as File | null,
        plan_width: room?.planWidth ?? 0,
        plan_height: room?.planHeight ?? 0,
    });

    function submit(event: FormEvent) {
        event.preventDefault();

        if (room) {
            form.put(`${root}/${room.id}`);
        } else {
            form.post(root);
        }
    }

    function choosePlan(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0] ?? null;

        if (!file) {
            planForm.setData('plan', null);
            return;
        }

        const image = new Image();
        image.onload = () => {
            planForm.setData({
                plan: file,
                plan_width: image.naturalWidth,
                plan_height: image.naturalHeight,
            });
        };
        image.src = URL.createObjectURL(file);
    }

    function uploadPlan(event: FormEvent) {
        event.preventDefault();

        if (!room || !planForm.data.plan) {
            return;
        }

        planForm.post(`/admin/rooms/${room.id}/plan`, {
            forceFormData: true,
            preserveScroll: true,
        });
    }

    return (
        <AppLayout>
            <Head title={editing ? 'Edit room' : 'New room'} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title={editing ? 'Edit room' : 'New room'}
                    description={`Rooms belong to ${building.name}. Seats are laid out on the room plan.`}
                    breadcrumbs={[
                        { label: 'Locations', href: '/admin/locations' },
                        { label: location.name, href: `/admin/locations/${location.id}/buildings` },
                        { label: building.name, href: root },
                        { label: editing ? room.name : 'New room' },
                    ]}
                />

                <form onSubmit={submit} className="w-full max-w-3xl">
                    <Card>
                        <CardHeader>
                            <CardTitle>Room details</CardTitle>
                            <CardDescription>Give the room a name and the floor it is on.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Name</Label>
                                <Input
                                    id="name"
                                    value={form.data.name}
                                    onChange={(event) => form.setData('name', event.target.value)}
                                    placeholder="Main room"
                                />
                                {form.errors.name && <p className="text-sm text-destructive">{form.errors.name}</p>}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="level">Floor</Label>
                                <Input
                                    id="level"
                                    type="number"
                                    value={form.data.level}
                                    onChange={(event) => form.setData('level', Number(event.target.value))}
                                />
                                {form.errors.level && <p className="text-sm text-destructive">{form.errors.level}</p>}
                            </div>
                        </CardContent>
                        <CardFooter className="gap-2">
                            <Button type="submit" disabled={form.processing}>
                                {editing ? 'Save room' : 'Create room'}
                            </Button>
                            <Button asChild type="button" variant="outline">
                                <Link href={root}>Cancel</Link>
                            </Button>
                        </CardFooter>
                    </Card>
                </form>

                {room && (
                    <form onSubmit={uploadPlan} className="w-full max-w-3xl">
                        <Card>
                            <CardHeader>
                                <CardTitle>Room plan</CardTitle>
                                <CardDescription>
                                    Upload a PNG, JPG or WebP image up to 5 MB. Seats are positioned as a percentage of
                                    the plan, so they scale with it.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-4">
                                {planUrl && (
                                    <div className="overflow-hidden rounded-lg border">
                                        <img
                                            src={planUrl}
                                            alt={`${room.name} room plan`}
                                            className="max-h-64 w-full object-contain"
                                        />
                                    </div>
                                )}
                                <div className="grid gap-2">
                                    <Label htmlFor="plan">Plan image</Label>
                                    <Input
                                        id="plan"
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        onChange={choosePlan}
                                    />
                                    {planForm.errors.plan && (
                                        <p className="text-sm text-destructive">{planForm.errors.plan}</p>
                                    )}
                                    {planForm.data.plan && (
                                        <p className="text-xs text-muted-foreground">
                                            Detected size: {planForm.data.plan_width} × {planForm.data.plan_height}px
                                        </p>
                                    )}
                                    {(planForm.errors.plan_width || planForm.errors.plan_height) && (
                                        <p className="text-sm text-destructive">
                                            {planForm.errors.plan_width ?? planForm.errors.plan_height}
                                        </p>
                                    )}
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button type="submit" disabled={planForm.processing || !planForm.data.plan}>
                                    <Upload /> Upload room plan
                                </Button>
                            </CardFooter>
                        </Card>
                    </form>
                )}

                {room && (
                    <Card className="w-full max-w-3xl">
                        <CardHeader>
                            <CardTitle>Seat layout</CardTitle>
                            <CardDescription>
                                Open the builder to place, move and label seats in this room.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button asChild variant="outline">
                                <Link href={`/admin/rooms/${room.id}/seats`}>
                                    <ImageIcon /> Open seat builder
                                </Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}
            </div>
        </AppLayout>
    );
}
