import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Info, LoaderCircle, Send, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import PageHeader from '@/components/page-header';
import PasswordInput from '@/components/password-input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';

type Encryption = 'tls' | 'starttls' | 'none';

interface MailSettings {
    host: string;
    port: number;
    encryption: Encryption;
    username: string | null;
    hasPassword: boolean;
    fromAddress: string;
    fromName: string;
}

interface Props {
    mail: MailSettings | null;
    /** False while the server's own mailer only writes email to its log. */
    serverDelivers: boolean;
}

const usualPorts: Record<Encryption, number> = { starttls: 587, tls: 465, none: 25 };

function FieldError({ id, message }: { id: string; message?: string }) {
    return message ? (
        <p id={id} className="text-sm text-destructive">
            {message}
        </p>
    ) : null;
}

export default function Email({ mail, serverDelivers }: Props) {
    const { auth, currentCompany } = usePage<SharedProps>().props;
    const companyName = currentCompany?.name ?? 'your company';
    const [testing, setTesting] = useState(false);
    const [confirmRemoval, setConfirmRemoval] = useState(false);
    const form = useForm({
        host: mail?.host ?? '',
        port: (mail?.port ?? 587) as number | '',
        encryption: mail?.encryption ?? ('starttls' as Encryption),
        username: mail?.username ?? '',
        password: '',
        from_address: mail?.fromAddress ?? '',
        from_name: mail?.fromName ?? currentCompany?.name ?? '',
    });

    function changeEncryption(encryption: Encryption) {
        form.setData((data) => ({
            ...data,
            encryption,
            // Follow along unless they typed a port of their own.
            port: data.port === usualPorts[data.encryption] ? usualPorts[encryption] : data.port,
        }));
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        form.put('/admin/email', {
            preserveScroll: true,
            onSuccess: () => {
                form.setDefaults({ ...form.data, password: '' });
                form.setData('password', '');
            },
        });
    }

    function sendTest() {
        setTesting(true);
        router.post('/admin/email/test', {}, { preserveScroll: true, onFinish: () => setTesting(false) });
    }

    function remove() {
        // A fresh page, so the form doesn't keep the removed server.
        router.delete('/admin/email', { preserveState: false });
    }

    return (
        <AppLayout>
            <Head title="Email" />
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
                <PageHeader
                    title="Email"
                    description={`The mail server that sends invitations and booking confirmations for ${companyName}.`}
                />
                {!mail && (
                    <Alert variant="info">
                        <Info />
                        <AlertTitle>
                            {serverDelivers ? 'Using the DeskFlow server’s email' : 'Email isn’t being delivered'}
                        </AlertTitle>
                        <AlertDescription>
                            {serverDelivers
                                ? 'Add your own mail server to send from your company’s address instead.'
                                : 'This DeskFlow server has no mail service, so invitations and confirmations don’t reach anyone until you add yours.'}
                        </AlertDescription>
                    </Alert>
                )}
                <form onSubmit={submit}>
                    <Card>
                        <CardHeader>
                            <CardTitle>SMTP server</CardTitle>
                            <CardDescription>
                                Only {companyName} uses it. Your email provider lists these values under SMTP.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-4 sm:grid-cols-2">
                            <div className="grid gap-2 sm:col-span-2">
                                <Label htmlFor="host">Host</Label>
                                <Input
                                    id="host"
                                    required
                                    value={form.data.host}
                                    placeholder="smtp.example.com"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    aria-invalid={Boolean(form.errors.host)}
                                    aria-describedby="host-error"
                                    onChange={(event) => form.setData('host', event.target.value)}
                                />
                                <FieldError id="host-error" message={form.errors.host} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="encryption">Encryption</Label>
                                <Select
                                    value={form.data.encryption}
                                    onValueChange={(value) => changeEncryption(value as Encryption)}
                                >
                                    <SelectTrigger
                                        id="encryption"
                                        className="w-full"
                                        aria-invalid={Boolean(form.errors.encryption)}
                                        aria-describedby="encryption-error"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent position="popper">
                                        <SelectItem value="starttls">STARTTLS</SelectItem>
                                        <SelectItem value="tls">TLS (SSL)</SelectItem>
                                        <SelectItem value="none">None</SelectItem>
                                    </SelectContent>
                                </Select>
                                <FieldError id="encryption-error" message={form.errors.encryption} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="port">Port</Label>
                                <Input
                                    id="port"
                                    type="number"
                                    inputMode="numeric"
                                    required
                                    min={1}
                                    max={65535}
                                    value={form.data.port}
                                    aria-invalid={Boolean(form.errors.port)}
                                    aria-describedby="port-error"
                                    onChange={(event) =>
                                        form.setData(
                                            'port',
                                            event.target.value === '' ? '' : Number(event.target.value),
                                        )
                                    }
                                />
                                <FieldError id="port-error" message={form.errors.port} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="username">Username</Label>
                                <Input
                                    id="username"
                                    value={form.data.username}
                                    autoComplete="off"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    aria-invalid={Boolean(form.errors.username)}
                                    aria-describedby="username-help username-error"
                                    onChange={(event) => form.setData('username', event.target.value)}
                                />
                                <p id="username-help" className="text-xs text-muted-foreground">
                                    Leave empty if the server needs no login.
                                </p>
                                <FieldError id="username-error" message={form.errors.username} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="password">Password</Label>
                                <PasswordInput
                                    id="password"
                                    value={form.data.password}
                                    autoComplete="new-password"
                                    placeholder={mail?.hasPassword ? 'Saved' : undefined}
                                    aria-invalid={Boolean(form.errors.password)}
                                    aria-describedby="password-help password-error"
                                    onChange={(event) => form.setData('password', event.target.value)}
                                />
                                {mail?.hasPassword && (
                                    <p id="password-help" className="text-xs text-muted-foreground">
                                        Leave empty to keep the saved password.
                                    </p>
                                )}
                                <FieldError id="password-error" message={form.errors.password} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="from_address">From address</Label>
                                <Input
                                    id="from_address"
                                    type="email"
                                    required
                                    value={form.data.from_address}
                                    placeholder="desks@example.com"
                                    aria-invalid={Boolean(form.errors.from_address)}
                                    aria-describedby="from_address-error"
                                    onChange={(event) => form.setData('from_address', event.target.value)}
                                />
                                <FieldError id="from_address-error" message={form.errors.from_address} />
                            </div>
                            <div className="grid content-start gap-2">
                                <Label htmlFor="from_name">From name</Label>
                                <Input
                                    id="from_name"
                                    required
                                    value={form.data.from_name}
                                    aria-invalid={Boolean(form.errors.from_name)}
                                    aria-describedby="from_name-error"
                                    onChange={(event) => form.setData('from_name', event.target.value)}
                                />
                                <FieldError id="from_name-error" message={form.errors.from_name} />
                            </div>
                        </CardContent>
                        <CardFooter className="flex flex-wrap justify-end gap-2">
                            {mail && (
                                <>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className="mr-auto text-destructive"
                                        onClick={() => setConfirmRemoval(true)}
                                    >
                                        <Trash2 /> Remove
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={testing || form.isDirty}
                                        title={
                                            form.isDirty ? 'Save your changes first' : `Sends to ${auth.user?.email}`
                                        }
                                        onClick={sendTest}
                                    >
                                        {testing ? <LoaderCircle className="animate-spin" /> : <Send />} Send test email
                                    </Button>
                                </>
                            )}
                            <Button type="submit" disabled={form.processing || !form.isDirty}>
                                {form.processing && <LoaderCircle className="animate-spin" />} Save
                            </Button>
                        </CardFooter>
                    </Card>
                </form>
            </div>

            <Dialog open={confirmRemoval} onOpenChange={setConfirmRemoval}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Remove this mail server?</DialogTitle>
                        <DialogDescription>
                            {serverDelivers
                                ? `${companyName}'s email goes back to being sent by the DeskFlow server.`
                                : 'Invitations and booking confirmations will no longer be emailed.'}{' '}
                            The saved password is deleted.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setConfirmRemoval(false)}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={remove}>
                            <Trash2 /> Remove
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
