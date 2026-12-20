import { Link, usePage } from '@inertiajs/react';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { SharedProps } from '@/types/auth';

interface Props {
    title: string;
    description?: string;
    children: ReactNode;
}

function SeatGrid() {
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-70">
            <div className="grid -rotate-6 scale-110 grid-cols-6 gap-3 md:gap-4">
                {Array.from({ length: 48 }, (_, index) => (
                    <div
                        key={index}
                        className={[
                            'size-12 rounded-md border border-primary/15 md:size-14',
                            index % 9 === 0 ? 'bg-primary/25' : index % 4 === 0 ? 'bg-primary/10' : 'bg-primary/[0.04]',
                        ].join(' ')}
                    />
                ))}
            </div>
        </div>
    );
}

function BrandPanel() {
    return (
        <aside
            aria-hidden
            className="relative hidden overflow-hidden border-l bg-primary/[0.06] lg:block dark:bg-primary/[0.08]"
        >
            <SeatGrid />
            <div className="relative flex h-full flex-col justify-between p-10 xl:p-14">
                <LogoMark className="size-10" />
                <div className="flex max-w-md flex-col gap-4">
                    <p className="text-3xl font-medium tracking-tight text-balance">
                        Every desk, room and booking in one calm place.
                    </p>
                    <p className="text-sm text-muted-foreground">
                        Find a free seat, reserve it for the day and keep your office running without spreadsheets.
                    </p>
                </div>
                <p className="text-xs text-muted-foreground">DeskFlow · Desk booking for modern teams</p>
            </div>
        </aside>
    );
}

export default function AuthLayout({ title, description, children }: Props) {
    const { flash } = usePage<SharedProps>().props;

    return (
        <div className="grid min-h-svh bg-background lg:grid-cols-2">
            <div className="flex min-h-svh flex-col">
                <div className="flex items-center justify-between gap-4 p-4 md:p-6">
                    <Link href="/" className="flex items-center gap-2 rounded-md font-medium">
                        <LogoMark />
                        <span className="tracking-tight">DeskFlow</span>
                    </Link>
                    <ThemeToggle />
                </div>
                <main id="main-content" className="flex flex-1 items-center justify-center px-4 pb-12 md:px-8">
                    <div className="w-full max-w-sm">
                        <div className="mb-6 flex flex-col gap-1.5">
                            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
                            {description && <p className="text-sm text-muted-foreground">{description}</p>}
                        </div>
                        {flash.error && (
                            <Alert variant="destructive" className="mb-5">
                                <CircleAlert />
                                <AlertDescription>{flash.error}</AlertDescription>
                            </Alert>
                        )}
                        {children}
                    </div>
                </main>
            </div>
            <BrandPanel />
        </div>
    );
}
