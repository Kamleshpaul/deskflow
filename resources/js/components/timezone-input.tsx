import type { ComponentProps } from 'react';

import { Input } from '@/components/ui/input';

/** Every IANA zone the browser knows, for suggestions; empty where the API is missing. */
function timezones(): string[] {
    try {
        return Intl.supportedValuesOf('timeZone');
    } catch {
        return [];
    }
}

/** The viewer's own timezone, a sensible default for a new office. */
export function browserTimezone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

/**
 * A text input for an IANA timezone with the full list as type-ahead suggestions, so admins pick
 * "Europe/Berlin" instead of guessing its spelling. The server still validates the value.
 */
export default function TimezoneInput({ id, ...props }: ComponentProps<typeof Input> & { id: string }) {
    const listId = `${id}-options`;

    return (
        <>
            <Input id={id} list={listId} autoComplete="off" spellCheck={false} {...props} />
            <datalist id={listId}>
                {timezones().map((zone) => (
                    <option key={zone} value={zone} />
                ))}
            </datalist>
        </>
    );
}
