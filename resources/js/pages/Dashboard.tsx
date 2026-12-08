import { Link, usePage } from '@inertiajs/react';
import { CalendarPlus, MapPin } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';

export default function Dashboard() {
    const { auth } = usePage<SharedProps>().props;

    return (
        <AppLayout>
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
                    <p className="text-muted-foreground">
                        Welcome back{auth.user ? `, ${auth.user.name}` : ''}. Your upcoming bookings will show up here.
                    </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <CalendarPlus className="size-4" /> Book a seat
                            </CardTitle>
                            <CardDescription>
                                Find a free desk on the floor map and reserve it for the day.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button asChild>
                                <Link href="/book">Book a seat</Link>
                            </Button>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <MapPin className="size-4" /> Offices
                            </CardTitle>
                            <CardDescription>Locations, floors and seats are managed by your admins.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <p className="text-sm text-muted-foreground">No locations have been set up yet.</p>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </AppLayout>
    );
}
