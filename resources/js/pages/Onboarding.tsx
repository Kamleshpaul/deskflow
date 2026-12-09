import { useForm } from '@inertiajs/react';
import { Building2, Ticket } from 'lucide-react';
import type { FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AppLayout from '@/layouts/AppLayout';

export default function Onboarding() {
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
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Welcome to DeskFlow</h1>
                    <p className="text-muted-foreground">
                        Create a company to start laying out your offices, or join one with an invite code.
                    </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    <Card>
                        <form onSubmit={createCompany} className="flex h-full flex-col">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Building2 className="size-4" /> Create a company
                                </CardTitle>
                                <CardDescription>You become the first admin of the company.</CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-1 flex-col gap-2">
                                <Label htmlFor="company-name">Company name</Label>
                                <Input
                                    id="company-name"
                                    value={createForm.data.name}
                                    placeholder="Acme Inc."
                                    onChange={(event) => createForm.setData('name', event.target.value)}
                                />
                                {createForm.errors.name && (
                                    <p className="text-sm text-destructive">{createForm.errors.name}</p>
                                )}
                            </CardContent>
                            <CardFooter>
                                <Button type="submit" className="w-full" disabled={createForm.processing}>
                                    Create company
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                    <Card>
                        <form onSubmit={joinCompany} className="flex h-full flex-col">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Ticket className="size-4" /> Join with invite code
                                </CardTitle>
                                <CardDescription>Ask a company admin for their invite code.</CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-1 flex-col gap-2">
                                <Label htmlFor="invite-code">Invite code</Label>
                                <Input
                                    id="invite-code"
                                    value={joinForm.data.invite_code}
                                    placeholder="ABCD1234"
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
                                    Join company
                                </Button>
                            </CardFooter>
                        </form>
                    </Card>
                </div>
            </div>
        </AppLayout>
    );
}
