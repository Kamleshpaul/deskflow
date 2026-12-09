import { Head, router, usePage } from '@inertiajs/react';
import { Copy, MoreHorizontal, RefreshCw, ShieldCheck, Ticket, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import PageHeader from '@/components/page-header';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AppLayout from '@/layouts/AppLayout';
import type { SharedProps } from '@/types/auth';
import type { CompanyRole, Member } from '@/types/models';

interface Props {
    members: Member[];
    inviteCode: string;
    currentMembershipId: number;
}

export default function Members({ members, inviteCode, currentMembershipId }: Props) {
    const { currentCompany } = usePage<SharedProps>().props;
    const adminCount = members.filter((member) => member.role === 'admin').length;
    const [pendingRemoval, setPendingRemoval] = useState<Member | null>(null);
    const [removing, setRemoving] = useState(false);

    function isLastAdmin(member: Member): boolean {
        return member.role === 'admin' && adminCount === 1 && member.id === currentMembershipId;
    }

    function changeRole(member: Member, role: CompanyRole) {
        if (role === member.role) {
            return;
        }

        router.patch(`/admin/members/${member.id}`, { role }, { preserveScroll: true });
    }

    function confirmRemoval() {
        if (!pendingRemoval) {
            return;
        }

        setRemoving(true);
        router.delete(`/admin/members/${pendingRemoval.id}`, {
            preserveScroll: true,
            onFinish: () => {
                setRemoving(false);
                setPendingRemoval(null);
            },
        });
    }

    async function copyInviteCode() {
        try {
            await navigator.clipboard.writeText(inviteCode);
            toast.success('Invite code copied.');
        } catch {
            toast.error('Could not copy the invite code.');
        }
    }

    function regenerateInviteCode() {
        router.post('/admin/invite-code', {}, { preserveScroll: true });
    }

    return (
        <AppLayout>
            <Head title="Members" />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Members"
                    description={`Manage who belongs to ${currentCompany?.name ?? 'your company'} and their role.`}
                />

                <Alert variant="info">
                    <Ticket />
                    <AlertTitle>Invite code</AlertTitle>
                    <AlertDescription>Share this code so people can join your company.</AlertDescription>
                    <AlertAction className="flex flex-wrap items-center gap-2">
                        <code className="rounded-md border border-info/30 bg-background/60 px-3 py-1.5 font-mono text-sm tracking-widest">
                            {inviteCode}
                        </code>
                        <Button type="button" variant="outline" size="sm" onClick={copyInviteCode}>
                            <Copy /> Copy
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={regenerateInviteCode}>
                            <RefreshCw /> Regenerate
                        </Button>
                    </AlertAction>
                </Alert>

                <Card>
                    <CardHeader>
                        <CardTitle>Company members</CardTitle>
                        <CardDescription>
                            {members.length} member{members.length === 1 ? '' : 's'} in this company.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Name</TableHead>
                                    <TableHead>Email</TableHead>
                                    <TableHead>Role</TableHead>
                                    <TableHead>Joined</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {members.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                                            No members yet.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {members.map((member) => (
                                    <TableRow key={member.id}>
                                        <TableCell className="font-medium">
                                            <span className="flex items-center gap-2">
                                                {member.name}
                                                {member.id === currentMembershipId && (
                                                    <Badge
                                                        variant="outline"
                                                        className="text-[10px] text-muted-foreground"
                                                    >
                                                        You
                                                    </Badge>
                                                )}
                                            </span>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">{member.email}</TableCell>
                                        <TableCell>
                                            <Badge
                                                variant="outline"
                                                className={
                                                    member.role === 'admin'
                                                        ? 'border-primary/20 bg-primary/10 text-primary'
                                                        : 'text-muted-foreground'
                                                }
                                            >
                                                {member.role === 'admin' ? 'Admin' : 'Member'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {member.joinedAt.slice(0, 10)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="icon-sm" aria-label="Member actions">
                                                        <MoreHorizontal />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuLabel>{member.name}</DropdownMenuLabel>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem
                                                        disabled={member.role === 'admin' || isLastAdmin(member)}
                                                        onClick={() => changeRole(member, 'admin')}
                                                    >
                                                        <ShieldCheck /> Make admin
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                        disabled={member.role === 'user'}
                                                        onClick={() => changeRole(member, 'user')}
                                                    >
                                                        <UserRound /> Make member
                                                    </DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem
                                                        variant="destructive"
                                                        disabled={isLastAdmin(member)}
                                                        onClick={() => setPendingRemoval(member)}
                                                    >
                                                        <Trash2 /> Remove member
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            <Dialog open={pendingRemoval !== null} onOpenChange={(open) => !open && setPendingRemoval(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Remove {pendingRemoval?.name}?</DialogTitle>
                        <DialogDescription>
                            They will lose access to {currentCompany?.name ?? 'this company'}. This cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPendingRemoval(null)}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" disabled={removing} onClick={confirmRemoval}>
                            <Trash2 /> Remove member
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </AppLayout>
    );
}
