export type CompanyRole = 'admin' | 'user';

export interface BookingRules {
    maxDaysAhead: number;
    allowedWeekdays: number;
    allowPast: boolean;
}

export interface CompanySummary {
    id: number;
    name: string;
    slug: string;
    role: CompanyRole;
}

export interface Flash {
    success: string | null;
    error: string | null;
}

export interface Member {
    id: number;
    userId: number;
    name: string;
    email: string;
    role: CompanyRole;
    joinedAt: string;
}
