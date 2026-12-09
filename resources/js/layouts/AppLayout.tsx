import { Link, usePage } from '@inertiajs/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
    BookmarkCheck,
    Building,
    CalendarPlus,
    ChevronsUpDown,
    ClipboardList,
    LayoutDashboard,
    LogOut,
    MapPin,
    Settings,
    Users,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarRail,
    SidebarTrigger,
} from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import type { SharedProps } from '@/types/auth';

interface Props {
    children: ReactNode;
}

function initials(name: string): string {
    return name
        .split(' ')
        .map((part) => part.charAt(0))
        .slice(0, 2)
        .join('')
        .toUpperCase();
}

export default function AppLayout({ children }: Props) {
    const page = usePage<SharedProps>();
    const { auth, currentCompany } = page.props;
    const user = auth.user;
    const path = page.url.split('?')[0];
    const isAdmin = currentCompany?.role === 'admin';

    const mainNav = currentCompany
        ? [
              { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
              { title: 'Book a seat', href: '/book', icon: CalendarPlus },
              { title: 'My bookings', href: '/my-bookings', icon: BookmarkCheck },
          ]
        : [{ title: 'Get started', href: '/onboarding', icon: Building }];

    const adminNav = isAdmin
        ? [
              { title: 'Locations', href: '/admin/locations', icon: MapPin },
              { title: 'Members', href: '/admin/members', icon: Users },
              { title: 'Settings', href: '/admin/settings', icon: Settings },
              { title: 'Bookings', href: '/admin/bookings', icon: ClipboardList },
          ]
        : [];

    useEffect(() => {
        const sharedFlash = page.props.flash;
        const pageFlash = page.flash;
        const success = typeof pageFlash.success === 'string' ? pageFlash.success : (sharedFlash?.success ?? undefined);
        const error = typeof pageFlash.error === 'string' ? pageFlash.error : (sharedFlash?.error ?? undefined);
        const message = typeof pageFlash.toast === 'string' ? pageFlash.toast : undefined;

        if (message) {
            toast(message);
        }
        if (success) {
            toast.success(success);
        }
        if (error) {
            toast.error(error);
        }
    }, [page]);

    return (
        <TooltipProvider>
            <SidebarProvider>
                <Sidebar collapsible="icon">
                    <SidebarHeader>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton size="lg" tooltip={currentCompany?.name ?? 'DeskFlow'}>
                                    <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                                        <Building className="size-4" />
                                    </div>
                                    <div className="grid flex-1 text-left text-sm leading-tight">
                                        <span className="truncate font-medium">
                                            {currentCompany?.name ?? 'DeskFlow'}
                                        </span>
                                        {!currentCompany && (
                                            <span className="truncate text-xs text-muted-foreground">
                                                No company yet
                                            </span>
                                        )}
                                    </div>
                                    {currentCompany && (
                                        <Badge variant="secondary" className="ml-auto">
                                            {isAdmin ? 'Admin' : 'Member'}
                                        </Badge>
                                    )}
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        </SidebarMenu>
                    </SidebarHeader>
                    <SidebarContent>
                        <SidebarGroup>
                            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
                            <SidebarGroupContent>
                                <SidebarMenu>
                                    {mainNav.map((item) => (
                                        <SidebarMenuItem key={item.href}>
                                            <SidebarMenuButton
                                                asChild
                                                isActive={path === item.href}
                                                tooltip={item.title}
                                            >
                                                <Link href={item.href}>
                                                    <item.icon />
                                                    <span>{item.title}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    ))}
                                </SidebarMenu>
                            </SidebarGroupContent>
                        </SidebarGroup>
                        {isAdmin && (
                            <SidebarGroup>
                                <SidebarGroupLabel>Admin</SidebarGroupLabel>
                                <SidebarGroupContent>
                                    <SidebarMenu>
                                        {adminNav.map((item) => (
                                            <SidebarMenuItem key={item.href}>
                                                <SidebarMenuButton
                                                    asChild
                                                    isActive={path === item.href}
                                                    tooltip={item.title}
                                                >
                                                    <Link href={item.href}>
                                                        <item.icon />
                                                        <span>{item.title}</span>
                                                    </Link>
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        ))}
                                    </SidebarMenu>
                                </SidebarGroupContent>
                            </SidebarGroup>
                        )}
                    </SidebarContent>
                    <SidebarFooter>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <SidebarMenuButton size="lg">
                                            <Avatar className="size-8 rounded-lg">
                                                <AvatarFallback className="rounded-lg">
                                                    {user ? initials(user.name) : 'DF'}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="grid flex-1 text-left text-sm leading-tight">
                                                <span className="truncate font-medium">{user?.name ?? 'Guest'}</span>
                                                <span className="truncate text-xs text-muted-foreground">
                                                    {user?.email ?? ''}
                                                </span>
                                            </div>
                                            <ChevronsUpDown className="ml-auto size-4" />
                                        </SidebarMenuButton>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        side="top"
                                        align="end"
                                        className="w-(--radix-dropdown-menu-trigger-width)"
                                    >
                                        <DropdownMenuLabel>My account</DropdownMenuLabel>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem asChild>
                                            <Link href="/logout" method="post" as="button" className="w-full">
                                                <LogOut />
                                                Log out
                                            </Link>
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </SidebarMenuItem>
                        </SidebarMenu>
                    </SidebarFooter>
                    <SidebarRail />
                </Sidebar>
                <SidebarInset>
                    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
                        <SidebarTrigger className="-ml-1" />
                        <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
                        <span className="text-sm font-medium">{currentCompany?.name ?? 'DeskFlow'}</span>
                    </header>
                    <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">{children}</div>
                </SidebarInset>
                <Toaster />
            </SidebarProvider>
        </TooltipProvider>
    );
}
