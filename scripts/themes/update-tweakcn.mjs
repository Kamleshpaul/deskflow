/**
 * Refreshes the bundled tweakcn presets (https://tweakcn.com, Apache-2.0), keeping only the
 * colours and corner radius DeskFlow uses. Run from the repository root:
 *
 *     node scripts/themes/update-tweakcn.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';

const REGISTRY = 'https://tweakcn.com/r/themes/registry.json';
const OUT = 'resources/js/themes/tweakcn.json';

const source = await readFile('resources/js/lib/theme.ts', 'utf8');
const tokens = [...source.match(/THEME_TOKENS = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);

const response = await fetch(REGISTRY);
if (!response.ok) {
    throw new Error(`${REGISTRY} answered ${response.status}`);
}

const { items } = await response.json();
const pick = (item, mode) =>
    Object.fromEntries(
        tokens.map((token) => {
            const value = item.cssVars[mode][token];
            if (!value) {
                throw new Error(`${item.name} has no ${mode} ${token}`);
            }
            return [token, value];
        }),
    );

const themes = items.map((item) => ({
    name: item.title,
    radius: Number.parseFloat(item.cssVars.light.radius),
    light: pick(item, 'light'),
    dark: pick(item, 'dark'),
}));

await writeFile(OUT, `${JSON.stringify(themes, null, 4)}\n`);
console.log(`Wrote ${themes.length} themes to ${OUT}`);
