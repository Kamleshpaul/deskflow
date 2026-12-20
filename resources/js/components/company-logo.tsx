import { LogoMark } from '@/components/logo';
import { cn } from '@/lib/utils';

/** The company's uploaded logo, or DeskFlow's mark when it has none. */
export default function CompanyLogo({ url, className }: { url?: string | null; className?: string }) {
    if (!url) {
        return <LogoMark className={className} />;
    }

    // White behind the image keeps dark, transparent logos readable in dark mode.
    return (
        <img src={url} alt="" className={cn('size-8 shrink-0 rounded-md border bg-white object-contain', className)} />
    );
}
