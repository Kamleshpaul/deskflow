import { useMemo } from 'react';

import { themeCss, type Theme } from '@/lib/theme';

/** Recolours the app while mounted. Sits in the body, so it wins over the stylesheet in the head. */
export default function ThemeStyle({ theme }: { theme: Theme }) {
    const css = useMemo(() => themeCss(theme), [theme]);

    return <style>{css}</style>;
}
