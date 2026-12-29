import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import PasswordInput from '@/components/password-input';
import SocialLogin, { type SocialProvider } from '@/components/social-login';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthLayout from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/auth';
import type { CompanyRole } from '@/types/models';

interface OpenInvitation {
    token: string;
    email: string;
    role: CompanyRole;
    companyName: string;
    hasAccount: boolean;
    isForYou: boolean;
}

interface Props {
    /** Null once it was accepted, revoked or has expired. */
    invitation: OpenInvitation | null;
    memberOf?: string | null;
    socialProviders?: SocialProvider[];
}

function CreateAccount({ invitation }: { invitation: OpenInvitation }) {
    const { data, setData, post, processing, errors, reset } = useForm({
        name: '',
        password: '',
        password_confirmation: '',
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        post(`/invitations/${invitation.token}`, { onError: () => reset('password', 'password_confirmation') });
    }

    return (
        <form onSubmit={submit} className="flex flex-col gap-5">
            <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={invitation.email} autoComplete="username" readOnly />
            </div>
            <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input
                    id="name"
                    value={data.name}
                    autoComplete="name"
                    autoFocus
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'name-error' : undefined}
                    onChange={(event) => setData('name', event.target.value)}
                />
                {errors.name && (
                    <p id="name-error" className="text-sm text-destructive">
                        {errors.name}
                    </p>
                )}
            </div>
            <div className="grid gap-2">
                <Label htmlFor="password">Password</Label>
                <PasswordInput
                    id="password"
                    value={data.password}
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    onChange={(event) => setData('password', event.target.value)}
                />
                {errors.password && (
                    <p id="password-error" className="text-sm text-destructive">
                        {errors.password}
                    </p>
                )}
            </div>
            <div className="grid gap-2">
                <Label htmlFor="password_confirmation">Confirm password</Label>
                <PasswordInput
                    id="password_confirmation"
                    value={data.password_confirmation}
                    autoComplete="new-password"
                    onChange={(event) => setData('password_confirmation', event.target.value)}
                />
            </div>
            <Button type="submit" className="w-full" disabled={processing}>
                {processing && <LoaderCircle className="animate-spin" />} Create account and join
            </Button>
        </form>
    );
}

export default function Invitation({ invitation, memberOf, socialProviders = [] }: Props) {
    const { auth, passwordLogin } = usePage<SharedProps>().props;
    const [accepting, setAccepting] = useState(false);

    if (!invitation) {
        return (
            <AuthLayout
                title="This invitation no longer works"
                description="It may have expired or been used already. Ask your admin to send you a new one."
            >
                <Head title="Invitation" />
                <Button className="w-full" asChild>
                    <Link href={auth.user ? '/dashboard' : '/login'}>{auth.user ? 'Continue' : 'Log in'}</Link>
                </Button>
            </AuthLayout>
        );
    }

    function accept() {
        setAccepting(true);
        router.put(`/invitations/${invitation?.token}`, {}, { onFinish: () => setAccepting(false) });
    }

    const signOut = (
        <Button className="w-full" variant="outline" onClick={() => router.post('/logout')}>
            Log out
        </Button>
    );

    return (
        <AuthLayout
            title={`Join ${invitation.companyName}`}
            description={`You're invited as ${invitation.role === 'admin' ? 'an admin' : 'a member'} with ${invitation.email}.`}
        >
            <Head title={`Join ${invitation.companyName}`} />
            {!auth.user && !invitation.hasAccount && (
                <>
                    <SocialLogin providers={socialProviders} />
                    {passwordLogin && <CreateAccount invitation={invitation} />}
                </>
            )}
            {!auth.user && invitation.hasAccount && (
                <div className="flex flex-col gap-4">
                    <p className="text-sm text-muted-foreground">
                        You already have a DeskFlow account. Log in to accept.
                    </p>
                    <Button className="w-full" asChild>
                        <Link href="/login">Log in</Link>
                    </Button>
                </div>
            )}
            {auth.user && !invitation.isForYou && (
                <div className="flex flex-col gap-4">
                    <p className="text-sm text-muted-foreground">
                        You&apos;re signed in as {auth.user.email}. Log out, then open the link again to accept with{' '}
                        {invitation.email}.
                    </p>
                    {signOut}
                </div>
            )}
            {auth.user && invitation.isForYou && memberOf && (
                <div className="flex flex-col gap-4">
                    <p className="text-sm text-muted-foreground">
                        You already belong to {memberOf}, and an account can only be in one company. Ask an admin there
                        to remove you first.
                    </p>
                    <Button className="w-full" asChild>
                        <Link href="/dashboard">Back to {memberOf}</Link>
                    </Button>
                </div>
            )}
            {auth.user && invitation.isForYou && !memberOf && (
                <Button className="w-full" disabled={accepting} onClick={accept}>
                    {accepting && <LoaderCircle className="animate-spin" />} Join {invitation.companyName}
                </Button>
            )}
        </AuthLayout>
    );
}
