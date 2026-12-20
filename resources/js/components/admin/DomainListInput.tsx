import { X } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Props {
    id: string;
    domains: string[];
    invalid?: boolean;
    onChange: (domains: string[]) => void;
}

/** Accepts "@acme.com", "name@acme.com" or several domains pasted at once. */
function parseDomains(text: string): string[] {
    return text
        .split(/[\s,;]+/)
        .map((part) => part.slice(part.lastIndexOf('@') + 1).toLowerCase())
        .filter(Boolean);
}

export default function DomainListInput({ id, domains, invalid, onChange }: Props) {
    const [draft, setDraft] = useState('');

    function addDraft() {
        const added = parseDomains(draft);

        if (added.length > 0) {
            onChange([...new Set([...domains, ...added])]);
        }
        setDraft('');
    }

    function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        // Enter adds the domain instead of saving the whole settings form.
        if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            addDraft();
        }
    }

    return (
        <div className="flex flex-col gap-2">
            <div className="flex gap-2">
                <Input
                    id={id}
                    value={draft}
                    placeholder="acme.com"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={invalid}
                    aria-describedby={`${id}-help`}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleKeyDown}
                    onBlur={addDraft}
                />
                <Button type="button" variant="outline" disabled={draft.trim() === ''} onClick={addDraft}>
                    Add
                </Button>
            </div>
            {domains.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="Allowed email domains">
                    {domains.map((domain) => (
                        <li key={domain}>
                            <Badge variant="secondary" className="gap-1 pr-1">
                                {domain}
                                <button
                                    type="button"
                                    aria-label={`Remove ${domain}`}
                                    className="rounded-sm p-0.5 hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                    onClick={() => onChange(domains.filter((other) => other !== domain))}
                                >
                                    <X className="size-3" />
                                </button>
                            </Badge>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
