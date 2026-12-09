import { createContext, useContext, useEffect, type ReactNode } from 'react';

import Breadcrumbs, { type Crumb } from '@/components/admin/Breadcrumbs';
import { cn } from '@/lib/utils';

/** Lets the app shell show the current page title (or breadcrumb slot) in the top bar. */
export const PageTitleContext = createContext<((title: string | null) => void) | null>(null);

function usePageTitle(title: string): void {
    const setTitle = useContext(PageTitleContext);

    useEffect(() => {
        if (!setTitle) {
            return;
        }

        setTitle(title);

        return () => setTitle(null);
    }, [setTitle, title]);
}

interface PageHeaderProps {
    title: string;
    description?: string;
    breadcrumbs?: Crumb[];
    actions?: ReactNode;
    className?: string;
}

export default function PageHeader({ title, description, breadcrumbs, actions, className }: PageHeaderProps) {
    usePageTitle(title);

    return (
        <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between', className)}>
            <div className="flex min-w-0 flex-col gap-1.5">
                {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
                <h1 className="text-xl font-semibold tracking-tight text-balance md:text-2xl">{title}</h1>
                {description && <p className="max-w-prose text-sm text-muted-foreground">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">{actions}</div>}
        </div>
    );
}
