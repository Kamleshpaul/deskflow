import { Link } from '@inertiajs/react';

import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';

interface Props {
    error: {
        status: number;
        message: string;
    };
}

export default function Error({ error }: Props) {
    return (
        <div className="flex min-h-svh flex-col items-center justify-center gap-8 bg-background px-6 text-foreground">
            <Link href="/" className="flex items-center gap-2 font-medium">
                <LogoMark />
                <span className="tracking-tight">DeskFlow</span>
            </Link>
            <main className="flex flex-col items-center gap-3 text-center">
                <span className="text-5xl font-semibold tracking-tight text-primary">{error.status}</span>
                <p className="max-w-md text-sm text-muted-foreground">{error.message}</p>
                <Button asChild variant="outline" className="mt-2">
                    <Link href="/">Back to DeskFlow</Link>
                </Button>
            </main>
        </div>
    );
}
