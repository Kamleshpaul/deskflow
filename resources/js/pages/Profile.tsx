import { Head, useForm, usePage } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import type { FormEvent } from 'react';

import PageHeader from '@/components/page-header';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';

interface Props {
    profile: {
        name: string;
        email: string;
        hasPassword: boolean;
    };
}

function FieldError({ id, message }: { id: string; message?: string }) {
    return message ? (
        <p id={id} className="text-sm text-destructive">
            {message}
        </p>
    ) : null;
}

function SaveButton({ processing, disabled, label }: { processing: boolean; disabled: boolean; label: string }) {
    return (
        <Button type="submit" disabled={processing || disabled}>
            {processing ? (
                <>
                    <LoaderCircle className="animate-spin" /> Saving…
                </>
            ) : (
                label
            )}
        </Button>
    );
}

function DetailsForm({ profile }: Props) {
    const { data, setData, patch, processing, errors, isDirty } = useForm({ name: profile.name });

    function submit(event: FormEvent) {
        event.preventDefault();
        patch('/profile', { preserveScroll: true });
    }

    return (
        <Card>
            <form onSubmit={submit} className="flex flex-col gap-6">
                <CardHeader>
                    <CardTitle>Your details</CardTitle>
                    <CardDescription>Your name is shown to colleagues on the seats you book.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    <div className="grid gap-2">
                        <Label htmlFor="name">Name</Label>
                        <Input
                            id="name"
                            value={data.name}
                            autoComplete="name"
                            aria-invalid={Boolean(errors.name)}
                            aria-describedby={errors.name ? 'name-error' : undefined}
                            onChange={(event) => setData('name', event.target.value)}
                        />
                        <FieldError id="name-error" message={errors.name} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="email">Email</Label>
                        <Input id="email" type="email" value={profile.email} readOnly disabled />
                    </div>
                </CardContent>
                <CardFooter className="justify-end">
                    <SaveButton processing={processing} disabled={!isDirty} label="Save details" />
                </CardFooter>
            </form>
        </Card>
    );
}

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
    const { data, setData, put, processing, errors, isDirty, reset } = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });
    const fields = [
        ...(hasPassword
            ? [{ key: 'current_password', label: 'Current password', autoComplete: 'current-password' } as const]
            : []),
        { key: 'password', label: 'New password', autoComplete: 'new-password' },
        { key: 'password_confirmation', label: 'Confirm new password', autoComplete: 'new-password' },
    ] as const;

    function submit(event: FormEvent) {
        event.preventDefault();
        put('/profile/password', { preserveScroll: true, onSuccess: () => reset() });
    }

    return (
        <Card>
            <form onSubmit={submit} className="flex flex-col gap-6">
                <CardHeader>
                    <CardTitle>{hasPassword ? 'Change password' : 'Set a password'}</CardTitle>
                    <CardDescription>
                        {hasPassword
                            ? 'Saving signs you out on your other devices.'
                            : 'You sign in with Google or Microsoft. A password lets you sign in with your email too.'}
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    {fields.map(({ key, label, autoComplete }) => (
                        <div key={key} className="grid gap-2">
                            <Label htmlFor={key}>{label}</Label>
                            <PasswordInput
                                id={key}
                                value={data[key]}
                                autoComplete={autoComplete}
                                aria-invalid={Boolean(errors[key])}
                                aria-describedby={errors[key] ? `${key}-error` : undefined}
                                onChange={(event) => setData(key, event.target.value)}
                            />
                            <FieldError id={`${key}-error`} message={errors[key]} />
                        </div>
                    ))}
                </CardContent>
                <CardFooter className="justify-end">
                    <SaveButton processing={processing} disabled={!isDirty} label="Save password" />
                </CardFooter>
            </form>
        </Card>
    );
}

export default function Profile({ profile }: Props) {
    const { passwordLogin } = usePage<SharedProps>().props;

    return (
        <AppLayout>
            <Head title="Profile" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader title="Profile" description={passwordLogin ? 'Your name and password.' : 'Your name.'} />
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <DetailsForm profile={profile} />
                    {passwordLogin && <PasswordForm hasPassword={profile.hasPassword} />}
                </div>
            </div>
        </AppLayout>
    );
}
