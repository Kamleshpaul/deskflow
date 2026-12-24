import { Link, router, useForm } from '@inertiajs/react';
import { Copy, LoaderCircle, MoreHorizontal, Send, Trash2 } from 'lucide-react';
import { useEffect, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CompanyRole, Invitation } from '@/types/models';

interface Props {
    invitations: Invitation[];
    /** False while email only reaches the server's log. */
    deliversEmail: boolean;
}

function status(invitation: Invitation, deliversEmail: boolean): string {
    if (invitation.isExpired) {
        return 'Expired. Send it again to renew it.';
    }
    if (invitation.sendError) {
        return `Not sent: ${invitation.sendError}`;
    }
    if (!deliversEmail) {
        return 'Not emailed. Copy the link to share it.';
    }

    return invitation.sentAt ? `Sent ${invitation.sentAt.slice(0, 10)}` : 'Sending…';
}

async function copyLink(url: string) {
    try {
        await navigator.clipboard.writeText(url);
        toast.success('Invitation link copied.');
    } catch {
        toast.error('Could not copy the link.');
    }
}

export default function InvitePeople({ invitations, deliversEmail }: Props) {
    const form = useForm<{ email: string; role: CompanyRole }>({ email: '', role: 'user' });

    const isSending =
        deliversEmail &&
        invitations.some((invitation) => !invitation.isExpired && !invitation.sentAt && !invitation.sendError);

    // The queue sends the email, so look again until it has.
    useEffect(() => {
        if (!isSending) {
            return;
        }

        const timer = setInterval(() => router.reload({ only: ['invitations'] }), 2000);

        return () => clearInterval(timer);
    }, [isSending]);

    function submit(event: FormEvent) {
        event.preventDefault();
        form.post('/admin/invitations', { preserveScroll: true, onSuccess: () => form.reset() });
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Invite by email</CardTitle>
                <CardDescription>
                    {deliversEmail ? (
                        'They get a link to join your company. It works for 7 days.'
                    ) : (
                        <>
                            Email isn&apos;t set up yet, so copy each invitation&apos;s link and share it yourself, or{' '}
                            <Link href="/admin/email" className="font-medium text-primary underline underline-offset-4">
                                add your mail server
                            </Link>
                            .
                        </>
                    )}
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
                <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="grid flex-1 gap-2 sm:max-w-sm">
                        <Label htmlFor="invite-email">Email</Label>
                        <Input
                            id="invite-email"
                            type="email"
                            required
                            value={form.data.email}
                            placeholder="name@company.com"
                            autoComplete="off"
                            aria-invalid={Boolean(form.errors.email)}
                            aria-describedby={form.errors.email ? 'invite-email-error' : undefined}
                            onChange={(event) => form.setData('email', event.target.value)}
                        />
                        {form.errors.email && (
                            <p id="invite-email-error" className="text-sm text-destructive">
                                {form.errors.email}
                            </p>
                        )}
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="invite-role">Role</Label>
                        <Select
                            value={form.data.role}
                            onValueChange={(role) => form.setData('role', role as CompanyRole)}
                        >
                            <SelectTrigger id="invite-role" className="w-full sm:w-32">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent position="popper">
                                <SelectItem value="user">Member</SelectItem>
                                <SelectItem value="admin">Admin</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <Button type="submit" className="sm:mt-[1.375rem]" disabled={form.processing}>
                        {form.processing ? <LoaderCircle className="animate-spin" /> : <Send />} Invite
                    </Button>
                </form>

                {invitations.length > 0 && (
                    <ul aria-label="Pending invitations" className="divide-y border-t">
                        {invitations.map((invitation) => (
                            <li key={invitation.id} className="flex items-center gap-3 py-3 last:pb-0">
                                <div className="min-w-0 flex-1">
                                    <p className="flex items-center gap-2 text-sm font-medium">
                                        <span className="truncate">{invitation.email}</span>
                                        {invitation.role === 'admin' && <Badge variant="outline">Admin</Badge>}
                                    </p>
                                    <p
                                        className={`text-xs break-words ${invitation.sendError || invitation.isExpired ? 'text-destructive' : 'text-muted-foreground'}`}
                                    >
                                        {status(invitation, deliversEmail)}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={invitation.isExpired}
                                    onClick={() => copyLink(invitation.url)}
                                >
                                    <Copy /> Copy link
                                </Button>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label={`Actions for ${invitation.email}`}
                                        >
                                            <MoreHorizontal />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem
                                            onClick={() =>
                                                router.put(
                                                    `/admin/invitations/${invitation.id}`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                        >
                                            <Send /> {deliversEmail ? 'Send again' : 'Renew for 7 days'}
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            variant="destructive"
                                            onClick={() =>
                                                router.delete(`/admin/invitations/${invitation.id}`, {
                                                    preserveScroll: true,
                                                })
                                            }
                                        >
                                            <Trash2 /> Revoke
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
