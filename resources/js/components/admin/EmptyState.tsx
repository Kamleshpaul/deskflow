import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';

interface EmptyStateProps {
    icon?: ReactNode;
    title: string;
    description: string;
    action?: ReactNode;
}

export default function EmptyState({ icon, title, description, action }: EmptyStateProps) {
    return (
        <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                {icon && <div className="flex size-10 items-center justify-center rounded-full bg-muted">{icon}</div>}
                <div className="flex flex-col gap-1">
                    <p className="font-medium">{title}</p>
                    <p className="text-sm text-muted-foreground">{description}</p>
                </div>
                {action}
            </CardContent>
        </Card>
    );
}
