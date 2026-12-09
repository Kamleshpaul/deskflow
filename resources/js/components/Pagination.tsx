import { Link } from '@inertiajs/react';

import { buttonVariants } from '@/components/ui/button';
import { cn } from 'cn';
import type { PaginationLink } from '@/types/pagination';

interface Props {
    links: PaginationLink[];
    className?: string;
}

/**
 * Paginator links from the backend. Labels come as HTML ("&laquo; Previous"), so they render
 * as markup, and every link keeps the current filters because the backend appends them.
 */
export default function Pagination({ links, className }: Props) {
    if (links.length <= 3) {
        return null;
    }

    return (
        <nav aria-label="Pagination" className={cn('flex flex-wrap items-center gap-1', className)}>
            {links.map((link, index) =>
                link.url ? (
                    <Link
                        key={`${link.label}-${index}`}
                        href={link.url}
                        preserveScroll
                        className={buttonVariants({
                            variant: link.active ? 'default' : 'ghost',
                            size: 'sm',
                        })}
                        dangerouslySetInnerHTML={{ __html: link.label }}
                    />
                ) : (
                    <span
                        key={`${link.label}-${index}`}
                        className={cn(
                            buttonVariants({ variant: 'ghost', size: 'sm' }),
                            'pointer-events-none opacity-50',
                        )}
                        dangerouslySetInnerHTML={{ __html: link.label }}
                    />
                ),
            )}
        </nav>
    );
}
