import { Head, useForm } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import type { FormEvent } from 'react';

import CompanyLogoInput from '@/components/admin/CompanyLogoInput';
import DomainListInput from '@/components/admin/DomainListInput';
import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TimezoneInput from '@/components/timezone-input';
import AppLayout from '@/layouts/AppLayout';

interface Props {
    company: {
        name: string;
        timezone: string;
        allowedEmailDomains: string[];
    };
    settings: {
        maxDaysAhead: number;
        allowedWeekdays: number;
        allowPast: boolean;
        halfDaySlots: boolean;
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
        allowed_email_domains: company.allowedEmailDomains,
        // Empty while someone clears the field to type a new number.
        max_days_ahead: settings.maxDaysAhead as number | '',
        allow_past: settings.allowPast,
        half_day_slots: settings.halfDaySlots,
        monday: (settings.allowedWeekdays & 1) !== 0,
        tuesday: (settings.allowedWeekdays & 2) !== 0,
        wednesday: (settings.allowedWeekdays & 4) !== 0,
        thursday: (settings.allowedWeekdays & 8) !== 0,
        friday: (settings.allowedWeekdays & 16) !== 0,
        saturday: (settings.allowedWeekdays & 32) !== 0,
        sunday: (settings.allowedWeekdays & 64) !== 0,
    });

    const noWeekdays = !(
        form.data.monday ||
        form.data.tuesday ||
        form.data.wednesday ||
        form.data.thursday ||
        form.data.friday ||
        form.data.saturday ||
        form.data.sunday
    );

    // A bad entry reports as `allowed_email_domains.2`, the list itself as `allowed_email_domains`.
    const domainError = Object.entries(form.errors).find(([field]) => field.startsWith('allowed_email_domains'))?.[1];

    function changeDomains(domains: string[]) {
        form.setData('allowed_email_domains', domains);

        const fields = (Object.keys(form.errors) as Array<keyof typeof form.errors>).filter((field) =>
            field.startsWith('allowed_email_domains'),
        );

        // Called without fields, clearErrors would clear the whole form's errors.
        if (fields.length > 0) {
            form.clearErrors(...fields);
        }
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        form.patch('/admin/settings', { preserveScroll: true });
    }

    return (
        <AppLayout>
            <Head title="Settings" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader title="Settings" description={`Booking rules and company details for ${company.name}.`} />
                <form onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>Company</CardTitle>
                            <CardDescription>Shown across DeskFlow and used for booking dates.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <CompanyLogoInput />
                            <div className="grid gap-2">
                                <Label htmlFor="name">Company name</Label>
                                <Input
                                    id="name"
                                    value={form.data.name}
                                    aria-invalid={Boolean(form.errors.name)}
                                    onChange={(event) => form.setData('name', event.target.value)}
                                />
                                {form.errors.name && <p className="text-sm text-destructive">{form.errors.name}</p>}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="timezone">Default timezone</Label>
                                <TimezoneInput
                                    id="timezone"
                                    value={form.data.timezone}
                                    placeholder="Europe/Berlin"
                                    aria-invalid={Boolean(form.errors.timezone)}
                                    onChange={(event) => form.setData('timezone', event.target.value)}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Used for company-wide reports and as the starting timezone for new buildings. Each
                                    building sets its own timezone for bookings.
                                </p>
                                {form.errors.timezone && (
                                    <p className="text-sm text-destructive">{form.errors.timezone}</p>
                                )}
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="allowed_email_domains">Allowed email domains</Label>
                                <DomainListInput
                                    id="allowed_email_domains"
                                    domains={form.data.allowed_email_domains}
                                    invalid={Boolean(domainError)}
                                    onChange={changeDomains}
                                />
                                <p id="allowed_email_domains-help" className="text-xs text-muted-foreground">
                                    {form.data.allowed_email_domains.length === 0
                                        ? 'Anyone with the invite code can join. Add a domain to let only those email addresses join and sign in.'
                                        : 'Only these email addresses can join and sign in. Members on other domains are signed out. List subdomains separately.'}
                                </p>
                                {domainError && <p className="text-sm text-destructive">{domainError}</p>}
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader>
                            <CardTitle>Booking rules</CardTitle>
                            <CardDescription>Control which days people may book seats for.</CardDescription>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="max_days_ahead">How many days ahead can people book?</Label>
                                <div className="flex items-center gap-2">
                                    <Input
                                        id="max_days_ahead"
                                        type="number"
                                        inputMode="numeric"
                                        required
                                        min={1}
                                        max={365}
                                        step={1}
                                        className="w-28"
                                        value={form.data.max_days_ahead}
                                        aria-invalid={Boolean(form.errors.max_days_ahead)}
                                        aria-describedby="max_days_ahead-help"
                                        onChange={(event) =>
                                            form.setData(
                                                'max_days_ahead',
                                                event.target.value === '' ? '' : Number(event.target.value),
                                            )
                                        }
                                    />
                                    <span className="text-sm text-muted-foreground">days</span>
                                </div>
                                <p id="max_days_ahead-help" className="text-xs text-muted-foreground">
                                    Any number from 1 to 365.
                                </p>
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
                            <div className="flex items-start gap-2">
                                <Checkbox
                                    id="half_day_slots"
                                    className="mt-0.5"
                                    checked={form.data.half_day_slots}
                                    onCheckedChange={(checked) => form.setData('half_day_slots', checked === true)}
                                />
                                <div className="grid gap-1">
                                    <Label htmlFor="half_day_slots" className="font-normal">
                                        Allow half-day bookings
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        People can book a morning or an afternoon instead of the whole day. A seat can
                                        host one morning and one afternoon booking on the same date.
                                    </p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                    {/* One save for both cards, so it's clear the company details are saved too. */}
                    <div className="flex flex-wrap items-center justify-end gap-3 lg:col-span-2">
                        {noWeekdays && (
                            <p className="text-sm text-destructive">Pick at least one weekday people can book.</p>
                        )}
                        {form.isDirty && !noWeekdays && (
                            <p className="text-sm text-muted-foreground">You have unsaved changes.</p>
                        )}
                        <Button type="submit" disabled={form.processing || noWeekdays || !form.isDirty}>
                            {form.processing ? (
                                <>
                                    <LoaderCircle className="animate-spin" /> Saving…
                                </>
                            ) : (
                                'Save settings'
                            )}
                        </Button>
                    </div>
                </form>
            </div>
        </AppLayout>
    );
}
