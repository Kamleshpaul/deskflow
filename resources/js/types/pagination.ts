export interface PaginationLink {
    url: string | null;
    label: string;
    active: boolean;
    page?: number | null;
}

/** The JSON shape Laravel's paginator serializes to. */
export interface Paginator<T> {
    current_page: number;
    data: T[];
    first_page_url: string;
    from: number | null;
    last_page: number;
    last_page_url: string;
    links: PaginationLink[];
    next_page_url: string | null;
    path: string;
    per_page: number;
    prev_page_url: string | null;
    to: number | null;
    total: number;
}
