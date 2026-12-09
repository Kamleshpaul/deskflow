import { router, usePage } from '@inertiajs/react';
import { Copy, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

    function isLastAdmin(member: Member): boolean {
        return member.role === 'admin' && adminCount === 1 && member.id === currentMembershipId;
    }

    function changeRole(member: Member, role: CompanyRole) {
        if (role === member.role) {
            return;
        }

        router.patch(`/admin/members/${member.id}`, { role }, { preserveScroll: true });
    }

    function removeMember(member: Member) {
        if (!window.confirm(`Remove ${member.name} from ${currentCompany?.name}?`)) {
            return;
        }

        router.delete(`/admin/members/${member.id}`, { preserveScroll: true });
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
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
                    <p className="text-muted-foreground">
                        Manage who belongs to {currentCompany?.name} and their role.
                    </p>
                </div>
                <Card>
                    <CardHeader>
                        <CardTitle>Invite code</CardTitle>
                        <CardDescription>Share this code so people can join your company.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap items-center gap-2">
                        <code className="rounded-md border bg-muted px-3 py-2 font-mono text-sm tracking-widest">
                            {inviteCode}
                        </code>
                        <Button type="button" variant="outline" size="sm" onClick={copyInviteCode}>
                            <Copy /> Copy
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={regenerateInviteCode}>
                            <RefreshCw /> Regenerate
                        </Button>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>Company members</CardTitle>
                        <CardDescription>{members.length} members in this company.</CardDescription>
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
                                {members.map((member) => (
                                    <TableRow key={member.id}>
                                        <TableCell className="font-medium">{member.name}</TableCell>
                                        <TableCell className="text-muted-foreground">{member.email}</TableCell>
                                        <TableCell>
                                            <Select
                                                value={member.role}
                                                disabled={isLastAdmin(member)}
                                                onValueChange={(value) => changeRole(member, value as CompanyRole)}
                                            >
                                                <SelectTrigger size="sm" className="w-32">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="admin">Admin</SelectItem>
                                                    <SelectItem value="user">User</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {member.joinedAt.slice(0, 10)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={isLastAdmin(member)}
                                                onClick={() => removeMember(member)}
                                            >
                                                <Trash2 /> Remove
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
