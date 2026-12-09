import type { CompanySummary, Flash } from './models';

export interface AuthUser {
    id: number;
    name: string;
    email: string;
}

/** The public Reverb settings the server shares with the browser. The secret never is. */
export interface ReverbConfig {
    key: string;
    host: string;
    port: number;
    scheme: string;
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
    reverb: ReverbConfig;
}
