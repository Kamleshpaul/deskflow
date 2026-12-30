import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import type { FormEvent } from 'react';

import PasswordInput from '@/components/password-input';
import SocialLogin, { type SocialProvider } from '@/components/social-login';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthLayout from '@/layouts/AuthLayout';
import type { SharedProps } from '@/types/auth';

export default function Login({ socialProviders }: { socialProviders: SocialProvider[] }) {
    const { passwordLogin, signup } = usePage<SharedProps>().props;
    const { data, setData, post, processing, errors, reset } = useForm({
        email: '',
        password: '',
        remember: false,
    });

    function submit(event: FormEvent) {
        event.preventDefault();
        post('/login', { onFinish: () => reset('password') });
    }

    return (
        <AuthLayout title="Welcome back" description="Sign in to your DeskFlow account">
            <Head title="Log in" />
            <SocialLogin providers={socialProviders} />
            {passwordLogin && (
                <>
                    <form onSubmit={submit} className="flex flex-col gap-5">
                        <div className="grid gap-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                value={data.email}
                                autoComplete="email"
                                autoCapitalize="none"
                                spellCheck={false}
                                autoFocus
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
                                autoComplete="current-password"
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
                        <label htmlFor="remember" className="flex w-fit items-center gap-2 text-sm">
                            <Checkbox
                                id="remember"
                                checked={data.remember}
                                onCheckedChange={(checked) => setData('remember', checked === true)}
                            />
                            Remember me
                        </label>
                        <Button type="submit" className="w-full" disabled={processing}>
                            {processing ? (
                                <>
                                    <LoaderCircle className="animate-spin" /> Signing in…
                                </>
                            ) : (
                                'Log in'
                            )}
                        </Button>
                    </form>
                    {signup && (
                        <p className="mt-6 text-center text-sm text-muted-foreground">
                            Don&apos;t have an account?{' '}
                            <Link
                                href="/register"
                                className="font-medium text-primary underline-offset-4 hover:underline"
                            >
                                Create one
                            </Link>
                        </p>
                    )}
                </>
            )}
        </AuthLayout>
    );
}
