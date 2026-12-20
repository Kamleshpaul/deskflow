import { Check, ChevronDown, Search, Shuffle } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { sameTheme, type Theme, type ThemeMode } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface Props {
    id: string;
    /** The theme being edited, which may no longer match any of the themes to pick from. */
    value: Theme;
    themes: Theme[];
    mode: ThemeMode;
    onSelect: (theme: Theme) => void;
}

function Swatches({ theme, mode }: { theme: Theme; mode: ThemeMode }) {
    return (
        <span className="flex shrink-0 gap-1" aria-hidden="true">
            {(['primary', 'accent', 'secondary', 'border'] as const).map((token) => (
                <span key={token} className="size-3.5 rounded-sm border" style={{ background: theme[mode][token] }} />
            ))}
        </span>
    );
}

/** A searchable dropdown of ready-made themes. */
export default function ThemePicker({ id, value, themes, mode, onSelect }: Props) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [active, setActive] = useState(0);
    const list = useRef<HTMLDivElement>(null);

    const matches = themes.filter((theme) => theme.name.toLowerCase().includes(search.trim().toLowerCase()));
    const isSelected = (theme: Theme) => theme.name === value.name && sameTheme(theme, value);
    const optionId = (index: number) => `${id}-option-${index}`;

    // Scrolls the list alone: scrollIntoView could move the page behind the dropdown too.
    function showActive() {
        const option = list.current?.children[active];

        if (!list.current || !(option instanceof HTMLElement)) {
            return;
        }

        const { offsetTop: top, offsetHeight: height } = option;
        const { scrollTop, clientHeight } = list.current;

        if (top < scrollTop) {
            list.current.scrollTop = top;
        } else if (top + height > scrollTop + clientHeight) {
            list.current.scrollTop = top + height - clientHeight;
        }
    }

    useEffect(showActive, [active]);

    function changeOpen(next: boolean) {
        if (next) {
            setSearch('');
            setActive(Math.max(0, themes.findIndex(isSelected)));
        }
        setOpen(next);
    }

    function select(theme: Theme) {
        onSelect(theme);
        setOpen(false);
    }

    function shuffle() {
        const others = themes.filter((theme) => !isSelected(theme));
        const theme = others[Math.floor(Math.random() * others.length)];

        setSearch('');
        setActive(themes.indexOf(theme));
        onSelect(theme);
    }

    function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive(Math.min(matches.length - 1, Math.max(0, active + step)));
        } else if (event.key === 'Enter' && matches[active]) {
            event.preventDefault();
            select(matches[active]);
        }
    }

    return (
        <Popover open={open} onOpenChange={changeOpen}>
            <PopoverTrigger asChild>
                <Button id={id} type="button" variant="outline" className="w-full justify-start gap-2.5 sm:w-72">
                    <Swatches theme={value} mode={mode} />
                    <span className="min-w-0 flex-1 truncate text-left">{value.name || 'Unnamed theme'}</span>
                    <ChevronDown className="text-muted-foreground" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                onOpenAutoFocus={showActive}
                className="w-(--radix-popover-trigger-width) min-w-64 gap-0 p-0"
            >
                <div className="flex items-center gap-2 border-b px-3">
                    <Search className="size-4 shrink-0 text-muted-foreground" />
                    <input
                        type="text"
                        role="combobox"
                        aria-label="Search themes"
                        aria-expanded={open}
                        aria-controls={`${id}-list`}
                        aria-activedescendant={matches[active] ? optionId(active) : undefined}
                        autoComplete="off"
                        placeholder="Search themes…"
                        value={search}
                        onChange={(event) => {
                            setSearch(event.target.value);
                            setActive(0);
                        }}
                        onKeyDown={onKeyDown}
                        className="h-10 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    />
                </div>
                <div className="flex items-center justify-between border-b py-1 pr-1.5 pl-3 text-xs text-muted-foreground">
                    <span aria-live="polite">
                        {matches.length} {matches.length === 1 ? 'theme' : 'themes'}
                    </span>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Try a random theme"
                        title="Try a random theme"
                        onClick={shuffle}
                    >
                        <Shuffle />
                    </Button>
                </div>
                <div
                    ref={list}
                    id={`${id}-list`}
                    role="listbox"
                    aria-label="Themes"
                    className="relative max-h-72 overflow-y-auto p-1"
                >
                    {matches.map((theme, index) => (
                        <div
                            key={theme.name}
                            id={optionId(index)}
                            role="option"
                            aria-selected={isSelected(theme)}
                            onMouseMove={() => setActive(index)}
                            onClick={() => select(theme)}
                            className={cn(
                                'flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm',
                                index === active && 'bg-accent text-accent-foreground',
                            )}
                        >
                            <Swatches theme={theme} mode={mode} />
                            <span className="min-w-0 flex-1 truncate">{theme.name}</span>
                            {isSelected(theme) && <Check className="size-4 shrink-0" />}
                        </div>
                    ))}
                </div>
                {matches.length === 0 && (
                    <p className="px-3 pb-3 text-center text-sm text-muted-foreground">No theme matches “{search}”.</p>
                )}
            </PopoverContent>
        </Popover>
    );
}
