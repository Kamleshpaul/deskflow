import { Link, usePage } from '@inertiajs/react';
import {
    BarChart3,
    BookmarkCheck,
    Building,
    CalendarPlus,
    ChevronsUpDown,
    ClipboardList,
    LayoutDashboard,
    LogOut,
    Mail,
    MapPin,
    Palette,
    Settings,
    Users,
    UserRound,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import CompanyLogo from '@/components/company-logo';
import LocationPicker from '@/components/location-picker';
import { PageTitleContext } from '@/components/page-header';
import ThemeStyle from '@/components/theme-style';
import { AppearanceMenuItems } from '@/components/theme-toggle';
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
    useSidebar,
} from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { SharedProps } from '@/types/auth';

interface Props {
    children: ReactNode;
}

const sectionLabels: Record<string, string> = {
    admin: 'Admin',
    locations: 'Locations',
    buildings: 'Buildings',
    rooms: 'Rooms',
    seats: 'Seat builder',
    members: 'Members',
    settings: 'Settings',
    bookings: 'Bookings',
    reports: 'Reports',
    dashboard: 'Dashboard',
    book: 'Book a seat',
    'my-bookings': 'My bookings',
    onboarding: 'Get started',
    login: 'Log in',
    register: 'Register',
    create: 'New',
    edit: 'Edit',
};

function routeLabel(path: string): string {
    const segments = path.split('/').filter((segment) => segment.length > 0 && !/^\d+$/.test(segment));
    const last = segments.at(-1);

    if (!last) {
        return 'Dashboard';
    }

    return sectionLabels[last] ?? last.replace(/-/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function initials(name: string): string {
    return name
        .split(' ')
        .map((part) => part.charAt(0))
        .slice(0, 2)
        .join('')
        .toUpperCase();
}

/** Closes the mobile sidebar sheet whenever Inertia navigates. */
function SidebarAutoClose() {
    const { isMobile, setOpenMobile } = useSidebar();
    const { url } = usePage();

    useEffect(() => {
        if (isMobile) {
            setOpenMobile(false);
        }
    }, [url, isMobile, setOpenMobile]);

    return null;
}

export default function AppLayout({ children }: Props) {
    const page = usePage<SharedProps>();
    const { auth, currentCompany } = page.props;
    const user = auth.user;
    const path = page.url.split('?')[0];
    const isAdmin = currentCompany?.role === 'admin';
    const [pageTitle, setPageTitle] = useState<string | null>(null);

    const mainNav = currentCompany
        ? [
              { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
              // Admins run the office; booking is for members.
              ...(isAdmin
                  ? []
                  : [
                        { title: 'Book a seat', href: '/book', icon: CalendarPlus },
                        { title: 'My bookings', href: '/my-bookings', icon: BookmarkCheck },
                    ]),
          ]
        : [{ title: 'Get started', href: '/onboarding', icon: Building }];

    const adminNav = isAdmin
        ? [
              { title: 'Locations', href: '/admin/locations', icon: MapPin },
              { title: 'Members', href: '/admin/members', icon: Users },
              { title: 'Settings', href: '/admin/settings', icon: Settings },
              { title: 'Email', href: '/admin/email', icon: Mail },
              { title: 'Theme', href: '/admin/theme', icon: Palette },
              { title: 'Bookings', href: '/admin/bookings', icon: ClipboardList },
              { title: 'Reports', href: '/admin/reports', icon: BarChart3 },
          ]
        : [];

    function isActive(href: string): boolean {
        if (path === href || path.startsWith(`${href}/`)) {
            return true;
        }

        return href === '/book' && path.startsWith('/rooms');
    }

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

    const activeClass =
        'bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary data-active:bg-primary/10 data-active:text-primary';

    return (
        <TooltipProvider>
            {currentCompany?.theme && <ThemeStyle theme={currentCompany.theme} />}
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:ring-2 focus:ring-ring"
            >
                Skip to content
            </a>
            <SidebarProvider>
                <Sidebar collapsible="icon">
                    <SidebarHeader>
                        <SidebarMenu>
                            <SidebarMenuItem>
                                <SidebarMenuButton size="lg" asChild tooltip={currentCompany?.name ?? 'DeskFlow'}>
                                    <Link href="/dashboard">
                                        <CompanyLogo url={currentCompany?.logoUrl} className="size-8!" />
                                        <div className="grid flex-1 text-left text-sm leading-tight">
                                            <span className="truncate font-medium">
                                                {currentCompany?.name ?? 'DeskFlow'}
                                            </span>
                                            <span className="truncate text-xs text-muted-foreground">
                                                {currentCompany
                                                    ? isAdmin
                                                        ? 'Administrator'
                                                        : 'Member'
                                                    : 'No company yet'}
                                            </span>
                                        </div>
                                        {currentCompany && (
                                            <Badge
                                                variant="outline"
                                                className="ml-auto h-4 border-primary/20 px-1.5 text-[10px] font-medium text-primary"
                                            >
                                                {isAdmin ? 'Admin' : 'Member'}
                                            </Badge>
                                        )}
                                    </Link>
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
                                                isActive={isActive(item.href)}
                                                tooltip={item.title}
                                                className={isActive(item.href) ? activeClass : undefined}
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
                                                    isActive={isActive(item.href)}
                                                    tooltip={item.title}
                                                    className={isActive(item.href) ? activeClass : undefined}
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
                                            <Link href="/profile">
                                                <UserRound /> Profile
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <AppearanceMenuItems />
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
                <SidebarInset id="main-content" tabIndex={-1} className="focus:outline-none">
                    <PageTitleContext.Provider value={setPageTitle}>
                        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
                            <SidebarTrigger className="-ml-1" />
                            <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                                {pageTitle ?? routeLabel(path)}
                            </span>
                            <LocationPicker />
                        </header>
                        <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">{children}</div>
                    </PageTitleContext.Provider>
                </SidebarInset>
                <Toaster />
                <SidebarAutoClose />
            </SidebarProvider>
        </TooltipProvider>
    );
}
