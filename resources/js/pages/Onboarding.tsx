import { Head, useForm, usePage } from '@inertiajs/react';
import { Building2, LoaderCircle, Ticket } from 'lucide-react';
import type { FormEvent } from 'react';

import PageHeader from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout';
import { cn } from '@/lib/utils';
import type { SharedProps } from '@/types/auth';

export default function Onboarding() {
    const { signup } = usePage<SharedProps>().props;
    const createForm = useForm({ name: '' });
    const joinForm = useForm({ invite_code: '' });

    function createCompany(event: FormEvent) {
        event.preventDefault();
        createForm.post('/onboarding/company');
    }

    function joinCompany(event: FormEvent) {
        event.preventDefault();
        joinForm.post('/onboarding/join');
    }

    return (
        <AppLayout>
            <Head title="Get started" />
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
                <PageHeader
                    title="Welcome to DeskFlow"
                    description={
                        signup
                            ? 'Create a company to start laying out your offices, or join an existing one with an invite code.'
                            : 'Join your company with an invite code, or open the invitation link your admin sent you.'
                    }
                />
                <div className={cn('grid gap-4', signup && 'md:grid-cols-2')}>
                    {signup && (
                        <Card>
                            <form onSubmit={createCompany} className="flex h-full flex-col">
                                <CardHeader>
                                    <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                        <Building2 className="size-5" />
                                    </div>
                                    <CardTitle>Create a company</CardTitle>
                                    <CardDescription>
                                        Start a fresh workspace for your team. You become the first admin.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="flex flex-1 flex-col gap-2">
                                    <Label htmlFor="company-name">Company name</Label>
                                    <Input
                                        id="company-name"
                                        value={createForm.data.name}
                                        placeholder="Acme Inc."
                                        autoComplete="organization"
                                        aria-invalid={Boolean(createForm.errors.name)}
                                        onChange={(event) => createForm.setData('name', event.target.value)}
                                    />
                                    {createForm.errors.name && (
                                        <p className="text-sm text-destructive">{createForm.errors.name}</p>
                                    )}
                                </CardContent>
                                <CardFooter>
                                    <Button type="submit" className="w-full" disabled={createForm.processing}>
                                        {createForm.processing ? (
                                            <>
                                                <LoaderCircle className="animate-spin" /> Creating…
                                            </>
                                        ) : (
                                            'Create company'
                                        )}
                                    </Button>
                                </CardFooter>
                            </form>
                        </Card>
                    )}
                    <Card>
                        <form onSubmit={joinCompany} className="flex h-full flex-col">
                            <CardHeader>
                                <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <Ticket className="size-5" />
                                </div>
                                <CardTitle>Join a company</CardTitle>
                                <CardDescription>
                                    Already have a workspace? Enter the invite code from your admin.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-1 flex-col gap-2">
                                <Label htmlFor="invite-code">Invite code</Label>
                                <Input
                                    id="invite-code"
                                    value={joinForm.data.invite_code}
                                    placeholder="ACME-DEMO"
                                    autoComplete="off"
                                    autoCapitalize="characters"
                                    spellCheck={false}
                                    aria-invalid={Boolean(joinForm.errors.invite_code)}
                                    onChange={(event) => joinForm.setData('invite_code', event.target.value)}
                                />
                                {joinForm.errors.invite_code && (
                                    <p className="text-sm text-destructive">{joinForm.errors.invite_code}</p>
                                )}
                            </CardContent>
                            <CardFooter>
                                <Button
                                    type="submit"
                                    variant="secondary"
                                    className="w-full"
                                    disabled={joinForm.processing}
                                >
                                    {joinForm.processing ? (
                                        <>
                                            <LoaderCircle className="animate-spin" /> Joining…
                                        </>
                                    ) : (
                                        'Join company'
                                    )}
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                </div>
                <p className="text-center text-xs text-muted-foreground">You can belong to one company at a time.</p>
            </div>
        </AppLayout>
    );
}
