import { useEffect, useSyncExternalStore } from 'react';

export type Appearance = 'light' | 'dark' | 'system';
export type ResolvedAppearance = 'light' | 'dark';

const STORAGE_KEY = 'deskflow-appearance';
const listeners = new Set<() => void>();

let current: Appearance | null = null;

function readStored(): Appearance {
    try {
        const value = window.localStorage.getItem(STORAGE_KEY);
        if (value === 'light' || value === 'dark' || value === 'system') {
            return value;
        }
    } catch {
        // localStorage can be unavailable (private mode, blocked cookies) - fall back to system.
    }

    return 'system';
}

function getAppearance(): Appearance {
    if (current === null) {
        current = readStored();
    }

    return current;
}

function systemPrefersDark(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveAppearance(appearance: Appearance): ResolvedAppearance {
    return appearance === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : appearance;
}

function applyAppearance(appearance: Appearance): void {
    if (typeof document === 'undefined') {
        return;
    }

    const dark = resolveAppearance(appearance) === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

function notify(): void {
    [...listeners].forEach((listener) => listener());
}

export function setAppearance(appearance: Appearance): void {
    current = appearance;

    try {
        window.localStorage.setItem(STORAGE_KEY, appearance);
    } catch {
        // Persisting is best effort; the class is still applied for this visit.
    }

    applyAppearance(appearance);
    notify();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function useAppearance() {
    const appearance = useSyncExternalStore(subscribe, getAppearance, () => 'system' as Appearance);
    const resolvedAppearance = useSyncExternalStore(
        subscribe,
        () => resolveAppearance(getAppearance()),
        () => 'light' as ResolvedAppearance,
    );

    useEffect(() => {
        applyAppearance(getAppearance());

        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemChange = () => {
            if (getAppearance() === 'system') {
                applyAppearance('system');
                notify();
            }
        };
        const onStorage = (event: StorageEvent) => {
            if (event.key !== STORAGE_KEY) {
                return;
            }
            current = readStored();
            applyAppearance(current);
            notify();
        };

        media.addEventListener('change', onSystemChange);
        window.addEventListener('storage', onStorage);

        return () => {
            media.removeEventListener('change', onSystemChange);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    return { appearance, resolvedAppearance, setAppearance };
}
