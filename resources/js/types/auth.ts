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
    /** Every location of the member's company, for the top bar's picker. Empty outside a company. */
    locations: Array<{ id: number; name: string }>;
    /** The location the member books in (their pick, else the first one). */
    currentLocationId: number | null;
    /** False when the server only allows Google and Microsoft sign-in. */
    passwordLogin: boolean;
    /** False when an invitation is the only way to get a new account. */
    signup: boolean;
    reverb: ReverbConfig;
}
