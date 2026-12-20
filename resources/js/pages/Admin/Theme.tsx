import { Head, router, usePage } from '@inertiajs/react';
import { Copy, LoaderCircle, Moon, Sun, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import ThemeColorField from '@/components/admin/ThemeColorField';
import ThemePicker from '@/components/admin/ThemePicker';
import PageHeader from '@/components/page-header';
import ThemeStyle from '@/components/theme-style';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppearance } from '@/hooks/use-appearance';
import AppLayout from '@/layouts/AppLayout';
import {
    THEME_TOKENS,
    contrast,
    isColor,
    parseThemeCss,
    sameTheme,
    themeCss,
    type Theme,
    type ThemeMode,
    type ThemeToken,
} from '@/lib/theme';
import tweakcn from '@/themes/tweakcn.json';
import type { SharedProps } from '@/types/auth';

import appCss from '../../../css/app.css?raw';

const CUSTOM_NAME = 'Custom theme';
/** DeskFlow's own colours, read from the stylesheet so they are only written down once. */
const DEFAULT_THEME = parseThemeCss(appCss, 'DeskFlow');
const PRESETS: Theme[] = [DEFAULT_THEME, ...tweakcn];

const GROUPS: Array<{ title: string; colors: Array<[ThemeToken, string]> }> = [
    {
        title: 'Brand',
        colors: [
            ['primary', 'Primary'],
            ['primary-foreground', 'Text on primary'],
            ['secondary', 'Secondary'],
            ['secondary-foreground', 'Text on secondary'],
            ['accent', 'Accent'],
            ['accent-foreground', 'Text on accent'],
        ],
    },
    {
        title: 'Page and cards',
        colors: [
            ['background', 'Page'],
            ['foreground', 'Text'],
            ['card', 'Card'],
            ['card-foreground', 'Card text'],
            ['popover', 'Menu'],
            ['popover-foreground', 'Menu text'],
            ['muted', 'Muted'],
            ['muted-foreground', 'Muted text'],
            ['border', 'Border'],
            ['input', 'Input border'],
            ['ring', 'Focus ring'],
            ['destructive', 'Delete and errors'],
        ],
    },
    {
        title: 'Sidebar',
        colors: [
            ['sidebar', 'Sidebar'],
            ['sidebar-foreground', 'Sidebar text'],
            ['sidebar-primary', 'Sidebar primary'],
            ['sidebar-primary-foreground', 'Text on sidebar primary'],
            ['sidebar-accent', 'Sidebar highlight'],
            ['sidebar-accent-foreground', 'Text on highlight'],
            ['sidebar-border', 'Sidebar border'],
            ['sidebar-ring', 'Sidebar focus ring'],
        ],
    },
    {
        title: 'Charts',
        colors: [
            ['chart-1', 'Chart 1'],
            ['chart-2', 'Chart 2'],
            ['chart-3', 'Chart 3'],
            ['chart-4', 'Chart 4'],
            ['chart-5', 'Chart 5'],
        ],
    },
];

/** Colours that follow another one for as long as they match it. */
const FOLLOWERS: Partial<Record<ThemeToken, ThemeToken[]>> = {
    primary: ['ring', 'sidebar-primary', 'sidebar-ring', 'chart-1'],
    'primary-foreground': ['sidebar-primary-foreground'],
};

const TEXT_PAIRS: Array<[text: ThemeToken, surface: ThemeToken, label: string]> = [
    ['foreground', 'background', 'page text'],
    ['card-foreground', 'card', 'card text'],
    ['popover-foreground', 'popover', 'menu text'],
    ['muted-foreground', 'background', 'muted text'],
    ['primary-foreground', 'primary', 'text on primary'],
    ['secondary-foreground', 'secondary', 'text on secondary'],
    ['sidebar-foreground', 'sidebar', 'sidebar text'],
];

function hardToRead(theme: Theme): string[] {
    return (['light', 'dark'] as const).flatMap((mode) =>
        TEXT_PAIRS.filter(([text, surface]) => contrast(theme[mode][text], theme[mode][surface]) < 3).map(
            ([, , label]) => `${label} (${mode})`,
        ),
    );
}

export default function ThemePage() {
    const { currentCompany } = usePage<SharedProps>().props;
    const saved = currentCompany?.theme ?? DEFAULT_THEME;
    const [draft, setDraft] = useState<Theme>(saved);
    const [pasted, setPasted] = useState('');
    const [pasteError, setPasteError] = useState<string | null>(null);
    const [errors, setErrors] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const { appearance, resolvedAppearance: mode, setAppearance } = useAppearance();
    const ownAppearance = useRef(appearance);

    // Switching between light and dark here is only to edit both; your own choice comes back after.
    useEffect(() => {
        const own = ownAppearance.current;

        return () => setAppearance(own);
    }, [setAppearance]);

    const dirty = draft.name !== saved.name || !sameTheme(draft, saved);
    const valid =
        draft.name.trim() !== '' &&
        THEME_TOKENS.every((token) => isColor(draft.light[token]) && isColor(draft.dark[token]));
    const warnings = valid ? hardToRead(draft) : [];

    function change(changes: Partial<Theme>) {
        const wasPreset = PRESETS.some((preset) => preset.name === draft.name);
        setDraft({ ...draft, name: wasPreset ? CUSTOM_NAME : draft.name, ...changes });
    }

    function changeColor(token: ThemeToken, value: string) {
        const colors = { ...draft[mode], [token]: value };

        for (const follower of FOLLOWERS[token] ?? []) {
            if (draft[mode][follower] === draft[mode][token]) {
                colors[follower] = value;
            }
        }

        change({ [mode]: colors });
    }

    function importCss() {
        try {
            setDraft(parseThemeCss(pasted, CUSTOM_NAME));
            setPasted('');
            setPasteError(null);
        } catch (error) {
            setPasteError(error instanceof Error ? error.message : 'This CSS could not be read.');
        }
    }

    async function copyCss() {
        try {
            await navigator.clipboard.writeText(themeCss(draft));
            toast.success('Theme CSS copied.');
        } catch {
            toast.error('Your browser blocked copying.');
        }
    }

    function save() {
        const options = {
            preserveScroll: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
            onSuccess: () => setErrors([]),
            onError: (failed: Record<string, string>) => setErrors(Object.values(failed)),
        };

        if (draft.name === DEFAULT_THEME.name && sameTheme(draft, DEFAULT_THEME)) {
            router.delete('/admin/theme', options);
        } else {
            router.put('/admin/theme', { ...draft }, options);
        }
    }

    return (
        <AppLayout>
            <Head title="Theme" />
            <ThemeStyle theme={draft} />
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
                <PageHeader
                    title="Theme"
                    description={`Colours for everyone in ${currentCompany?.name ?? 'your company'}. What you pick shows here right away, and for the others once you save.`}
                />

                <Card>
                    <CardHeader>
                        <CardTitle>Build your own</CardTitle>
                        <CardDescription>
                            Start from a ready-made theme by{' '}
                            <a
                                href="https://tweakcn.com"
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary underline-offset-4 hover:underline"
                            >
                                tweakcn
                            </a>
                            , then change any colour. Light and dark mode each have their own.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-6">
                        <div className="flex flex-wrap items-end gap-4">
                            <div className="grid w-full gap-2 sm:w-auto">
                                <Label htmlFor="theme-preset">Start from</Label>
                                <ThemePicker
                                    id="theme-preset"
                                    value={draft}
                                    themes={PRESETS}
                                    mode={mode}
                                    onSelect={setDraft}
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="theme-name">Theme name</Label>
                                <Input
                                    id="theme-name"
                                    className="w-56"
                                    maxLength={60}
                                    value={draft.name}
                                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="theme-radius">Corner radius: {draft.radius}rem</Label>
                                <input
                                    id="theme-radius"
                                    type="range"
                                    min={0}
                                    max={2}
                                    step={0.025}
                                    value={draft.radius}
                                    onChange={(event) => change({ radius: Number(event.target.value) })}
                                    className="h-8 w-48 cursor-pointer accent-primary"
                                />
                            </div>
                            <div className="flex gap-1" role="group" aria-label="Colours to edit">
                                {(['light', 'dark'] as const).map((option: ThemeMode) => (
                                    <Button
                                        key={option}
                                        type="button"
                                        variant={mode === option ? 'secondary' : 'outline'}
                                        aria-pressed={mode === option}
                                        onClick={() => setAppearance(option)}
                                    >
                                        {option === 'light' ? <Sun /> : <Moon />}
                                        {option === 'light' ? 'Light colours' : 'Dark colours'}
                                    </Button>
                                ))}
                            </div>
                        </div>
                        {GROUPS.map((group) => (
                            <fieldset key={group.title} className="grid gap-3">
                                <legend className="mb-3 text-sm font-medium">{group.title}</legend>
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {group.colors.map(([token, label]) => (
                                        <ThemeColorField
                                            key={token}
                                            id={`theme-${token}`}
                                            label={label}
                                            value={draft[mode][token]}
                                            onChange={(value) => changeColor(token, value)}
                                        />
                                    ))}
                                </div>
                            </fieldset>
                        ))}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Import from tweakcn</CardTitle>
                        <CardDescription>
                            Design a theme in the{' '}
                            <a
                                href="https://tweakcn.com/editor/theme"
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary underline-offset-4 hover:underline"
                            >
                                tweakcn editor
                            </a>
                            , copy its CSS and paste it here. Colours and corner radius are used; fonts and shadows are
                            not.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                        <Label htmlFor="theme-css" className="sr-only">
                            Theme CSS
                        </Label>
                        <textarea
                            id="theme-css"
                            rows={5}
                            spellCheck={false}
                            value={pasted}
                            onChange={(event) => setPasted(event.target.value)}
                            placeholder={':root {\n  --background: …;\n}\n.dark {\n  --background: …;\n}'}
                            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 font-mono text-xs placeholder:text-muted-foreground"
                        />
                        {pasteError && <p className="text-sm text-destructive">{pasteError}</p>}
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" disabled={pasted.trim() === ''} onClick={importCss}>
                                Use this CSS
                            </Button>
                            <Button type="button" variant="ghost" onClick={() => void copyCss()}>
                                <Copy /> Copy current theme as CSS
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 border-t bg-background py-3">
                    {errors.length > 0 && <p className="text-sm text-destructive">{errors[0]}</p>}
                    {!valid && (
                        <p className="text-sm text-destructive">Give the theme a name and fix the marked colours.</p>
                    )}
                    {warnings.length > 0 && (
                        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <TriangleAlert className="size-4 shrink-0" /> Hard to read: {warnings.join(', ')}.
                        </p>
                    )}
                    {dirty && valid && <p className="text-sm text-muted-foreground">You have unsaved changes.</p>}
                    <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
                        Discard
                    </Button>
                    <Button type="button" disabled={!dirty || !valid || saving} onClick={save}>
                        {saving && <LoaderCircle className="animate-spin" />}
                        {saving ? 'Saving…' : 'Save theme'}
                    </Button>
                </div>
            </div>
        </AppLayout>
    );
}
