import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AppLayout from '@/layouts/AppLayout';

interface Props {
    company: {
        name: string;
        timezone: string;
    };
    settings: {
        maxDaysAhead: number;
        allowedWeekdays: number;
        allowPast: boolean;
    };
}

const weekdays = [
    { key: 'monday', label: 'Monday', bit: 1 },
    { key: 'tuesday', label: 'Tuesday', bit: 2 },
    { key: 'wednesday', label: 'Wednesday', bit: 4 },
    { key: 'thursday', label: 'Thursday', bit: 8 },
    { key: 'friday', label: 'Friday', bit: 16 },
    { key: 'saturday', label: 'Saturday', bit: 32 },
    { key: 'sunday', label: 'Sunday', bit: 64 },
] as const;

export default function Settings({ company, settings }: Props) {
    const form = useForm({
        name: company.name,
        timezone: company.timezone,
        max_days_ahead: settings.maxDaysAhead,
        allow_past: settings.allowPast,
        monday: (settings.allowedWeekdays & 1) !== 0,
        tuesday: (settings.allowedWeekdays & 2) !== 0,
        wednesday: (settings.allowedWeekdays & 4) !== 0,
        thursday: (settings.allowedWeekdays & 8) !== 0,
        friday: (settings.allowedWeekdays & 16) !== 0,
        saturday: (settings.allowedWeekdays & 32) !== 0,
        sunday: (settings.allowedWeekdays & 64) !== 0,
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        form.patch('/admin/settings', { preserveScroll: true });
    }

    return (
        <AppLayout>
            <div className="flex w-full max-w-2xl flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
                    <p className="text-muted-foreground">Booking rules and company details for {company.name}.</p>
                </div>
                <form onSubmit={submit}>
                    <Card>
                        <CardHeader>
                            <CardTitle>Company</CardTitle>
                            <CardDescription>Shown across DeskFlow and used for booking dates.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Company name</Label>
                                <Input
                                    id="name"
                                    value={form.data.name}
                                    onChange={(event) => form.setData('name', event.target.value)}
                                />
                                {form.errors.name && <p className="text-sm text-destructive">{form.errors.name}</p>}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="timezone">Timezone</Label>
                                <Input
                                    id="timezone"
                                    value={form.data.timezone}
                                    placeholder="Europe/Berlin"
                                    onChange={(event) => form.setData('timezone', event.target.value)}
                                />
                                {form.errors.timezone && (
                                    <p className="text-sm text-destructive">{form.errors.timezone}</p>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                    <Card className="mt-4">
                        <CardHeader>
                            <CardTitle>Booking rules</CardTitle>
                            <CardDescription>Control which days people may book seats for.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="max_days_ahead">How many days ahead can people book?</Label>
                                <Select
                                    value={String(form.data.max_days_ahead)}
                                    onValueChange={(value) => form.setData('max_days_ahead', Number(value))}
                                >
                                    <SelectTrigger id="max_days_ahead" className="w-48">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {[7, 14, 30, 60, 90, 180, 365].map((days) => (
                                            <SelectItem key={days} value={String(days)}>
                                                {days} days
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {form.errors.max_days_ahead && (
                                    <p className="text-sm text-destructive">{form.errors.max_days_ahead}</p>
                                )}
                            </div>
                            <div className="grid gap-2">
                                <Label>Allowed weekdays</Label>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    {weekdays.map((day) => (
                                        <div key={day.key} className="flex items-center gap-2">
                                            <Checkbox
                                                id={day.key}
                                                checked={form.data[day.key]}
                                                onCheckedChange={(checked) => form.setData(day.key, checked === true)}
                                            />
                                            <Label htmlFor={day.key} className="font-normal">
                                                {day.label}
                                            </Label>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="allow_past"
                                    checked={form.data.allow_past}
                                    onCheckedChange={(checked) => form.setData('allow_past', checked === true)}
                                />
                                <Label htmlFor="allow_past" className="font-normal">
                                    Allow booking past dates
                                </Label>
                            </div>
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" disabled={form.processing}>
                                Save settings
                            </Button>
                        </CardFooter>
                    </Card>
                </form>
            </div>
        </AppLayout>
    );
}
