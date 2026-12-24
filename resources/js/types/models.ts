import type { Theme } from '@/lib/theme';

export type CompanyRole = 'admin' | 'user';

/** Half-day slots. `full_day` is the only option when a company turns half days off. */
export type BookingSlot = 'full_day' | 'morning' | 'afternoon';

export interface BookingRules {
    maxDaysAhead: number;
    allowedWeekdays: number;
    allowPast: boolean;
    halfDaySlots: boolean;
}

export interface CompanySummary {
    id: number;
    name: string;
    slug: string;
    role: CompanyRole;
    /** The uploaded logo, or null to show DeskFlow's own mark. */
    logoUrl: string | null;
    /** The company's own colours, or null for DeskFlow's. */
    theme: Theme | null;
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

/** An emailed invitation nobody has accepted yet. */
export interface Invitation {
    id: number;
    email: string;
    role: CompanyRole;
    url: string;
    expiresAt: string;
    isExpired: boolean;
    sentAt: string | null;
    /** Why the last attempt to email it failed. */
    sendError: string | null;
}
