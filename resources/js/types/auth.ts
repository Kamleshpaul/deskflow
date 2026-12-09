import type { CompanySummary, Flash } from './models';

export interface AuthUser {
    id: number;
    name: string;
    email: string;
}

export interface SharedProps {
    [key: string]: unknown;
    name: string;
    status: string | null;
    flash: Flash;
    auth: {
        user: AuthUser | null;
    };
    currentCompany: CompanySummary | null;
}
