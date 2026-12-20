/** The colours a company theme sets. The server accepts exactly these (`THEME_TOKENS` in models/company.rs). */
export const THEME_TOKENS = [
    'background',
    'foreground',
    'card',
    'card-foreground',
    'popover',
    'popover-foreground',
    'primary',
    'primary-foreground',
    'secondary',
    'secondary-foreground',
    'muted',
    'muted-foreground',
    'accent',
    'accent-foreground',
    'destructive',
    'border',
    'input',
    'ring',
    'chart-1',
    'chart-2',
    'chart-3',
    'chart-4',
    'chart-5',
    'sidebar',
    'sidebar-foreground',
    'sidebar-primary',
    'sidebar-primary-foreground',
    'sidebar-accent',
    'sidebar-accent-foreground',
    'sidebar-border',
    'sidebar-ring',
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeMode = 'light' | 'dark';
export type ThemeColors = Record<ThemeToken, string>;

export interface Theme {
    name: string;
    /** Corner radius in rem. */
    radius: number;
    light: ThemeColors;
    dark: ThemeColors;
}

const COLOR =
    /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(oklch|oklab|hsla?|rgba?|lab|lch)\([0-9a-z.%,/ +-]{1,60}\))$/i;

export function isColor(value: string): boolean {
    return COLOR.test(value);
}

/** The stylesheet for a theme. Half-typed colours are left out, so the app keeps the one below it. */
export function themeCss(theme: Theme): string {
    const block = (selector: string, colors: ThemeColors) =>
        `${selector}{${THEME_TOKENS.filter((token) => isColor(colors[token] ?? ''))
            .map((token) => `--${token}:${colors[token]};`)
            .join('')}--radius:${theme.radius}rem}`;

    return block(':root', theme.light) + block('.dark', theme.dark);
}

export function sameTheme(a: Theme, b: Theme): boolean {
    return (
        a.radius === b.radius &&
        THEME_TOKENS.every((token) => a.light[token] === b.light[token] && a.dark[token] === b.dark[token])
    );
}

/** Where a pasted theme without sidebar colours takes them from. */
const FALLBACKS: Partial<Record<ThemeToken, ThemeToken>> = {
    sidebar: 'background',
    'sidebar-foreground': 'foreground',
    'sidebar-primary': 'primary',
    'sidebar-primary-foreground': 'primary-foreground',
    'sidebar-accent': 'accent',
    'sidebar-accent-foreground': 'accent-foreground',
    'sidebar-border': 'border',
    'sidebar-ring': 'ring',
};

/** Reads the `:root` and `.dark` colours out of a shadcn/tweakcn stylesheet. Throws a message to show. */
export function parseThemeCss(css: string, name: string): Theme {
    const read = (selector: string) => {
        const block = new RegExp(`(?:^|[\\s}])${selector}\\s*\\{([^}]*)\\}`).exec(
            css.replace(/\/\*[\s\S]*?\*\//g, ''),
        )?.[1];

        if (block === undefined) {
            throw new Error(`Paste the whole CSS: the ${selector.replace('\\', '')} block is missing.`);
        }

        return new Map([...block.matchAll(/--([\w-]+)\s*:\s*([^;]+);?/g)].map((match) => [match[1], match[2].trim()]));
    };
    const colors = (values: Map<string, string>, mode: ThemeMode) => {
        const result = {} as ThemeColors;

        for (const token of THEME_TOKENS) {
            const alias = token === 'sidebar' ? values.get('sidebar-background') : undefined;
            const fallback = FALLBACKS[token];
            const raw = values.get(token) ?? alias ?? (fallback && result[fallback]);
            // Tailwind 3 themes list bare HSL channels, such as `222 47% 11%`.
            const value = raw && /^[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%/.test(raw) ? `hsl(${raw})` : raw;

            if (!value || !isColor(value)) {
                throw new Error(`The ${mode} colour --${token} is ${value ? 'not a plain colour' : 'missing'}.`);
            }

            result[token] = value;
        }

        return result;
    };

    const light = read(':root');
    const radius = light.get('radius') ?? '0.5rem';
    const size = Number.parseFloat(radius) / (radius.endsWith('px') ? 16 : 1);

    return {
        name,
        radius: Number.isFinite(size) ? Math.min(2, Math.max(0, size)) : 0.5,
        light: colors(light, 'light'),
        dark: colors(read('\\.dark'), 'dark'),
    };
}

const rgbCache = new Map<string, [number, number, number]>();
let canvas: CanvasRenderingContext2D | null = null;

/** The sRGB channels of any CSS colour, as the browser paints it. */
function toRgb(color: string): [number, number, number] {
    const cached = rgbCache.get(color);

    if (cached) {
        return cached;
    }

    // Server-side rendering has no canvas; the browser renders again and gets the real colour.
    if (typeof document === 'undefined') {
        return [0, 0, 0];
    }

    canvas ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
        willReadFrequently: true,
    });

    if (!canvas || !isColor(color)) {
        return [0, 0, 0];
    }

    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [red, green, blue] = canvas.getImageData(0, 0, 1, 1).data;
    const rgb: [number, number, number] = [red, green, blue];
    rgbCache.set(color, rgb);

    return rgb;
}

/** The `#rrggbb` a native colour picker needs. */
export function toHex(color: string): string {
    return `#${toRgb(color)
        .map((channel) => channel.toString(16).padStart(2, '0'))
        .join('')}`;
}

/** The WCAG contrast ratio between two colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
    const luminance = (color: string) => {
        const [red, green, blue] = toRgb(color).map((channel) => {
            const value = channel / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });

        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);

    return (light + 0.05) / (dark + 0.05);
}
