export interface AuthUser {
    id: number;
    name: string;
    email: string;
}

export interface SharedProps {
    [key: string]: unknown;
    name: string;
    status: string | null;
    auth: {
        user: AuthUser | null;
    };
}
