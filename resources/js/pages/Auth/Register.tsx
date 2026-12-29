import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import type { FormEvent } from 'react';

import PasswordInput from '@/components/password-input';
import SocialLogin, { type SocialProvider } from '@/components/social-login';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthLayout from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/auth';

export default function Register({ socialProviders }: { socialProviders: SocialProvider[] }) {
    const { passwordLogin } = usePage<SharedProps>().props;
    const { data, setData, post, processing, errors, reset } = useForm({
        name: '',
        email: '',
        password: '',
        password_confirmation: '',
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        post('/register', { onFinish: () => reset('password', 'password_confirmation') });
    }

    return (
        <AuthLayout title="Create an account" description="Start booking desks with DeskFlow">
            <Head title="Create account" />
            <SocialLogin providers={socialProviders} />
            {passwordLogin && (
                <form onSubmit={submit} className="flex flex-col gap-5">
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
                        <Label htmlFor="email">Email</Label>
                        <Input
                            id="email"
                            type="email"
                            value={data.email}
                            autoComplete="email"
                            autoCapitalize="none"
                            spellCheck={false}
                            aria-invalid={Boolean(errors.email)}
                            aria-describedby={errors.email ? 'email-error' : undefined}
                            onChange={(event) => setData('email', event.target.value)}
                        />
                        {errors.email && (
                            <p id="email-error" className="text-sm text-destructive">
                                {errors.email}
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
                            aria-invalid={Boolean(errors.password_confirmation)}
                            aria-describedby={errors.password_confirmation ? 'password-confirmation-error' : undefined}
                            onChange={(event) => setData('password_confirmation', event.target.value)}
                        />
                        {errors.password_confirmation && (
                            <p id="password-confirmation-error" className="text-sm text-destructive">
                                {errors.password_confirmation}
                            </p>
                        )}
                    </div>
                    <Button type="submit" className="w-full" disabled={processing}>
                        {processing ? (
                            <>
                                <LoaderCircle className="animate-spin" /> Creating account…
                            </>
                        ) : (
                            'Create account'
                        )}
                    </Button>
                </form>
            )}
            <p className="mt-6 text-center text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
                    Log in
                </Link>
            </p>
        </AuthLayout>
    );
}
