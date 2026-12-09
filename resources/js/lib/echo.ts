import { configureEcho } from '@laravel/echo-react';

import type { ReverbConfig } from '@/types/auth';

let configured = false;

/**
 * The host the browser should connect to. A release defaults REVERB_HOST to localhost, but
 * the page may be opened from another machine on the LAN, so use the address it was served
 * from instead.
 */
function connectionHost(host: string): string {
    const normalized = host.trim().toLowerCase();
    const loopback =
        normalized === '' ||
        normalized === 'localhost' ||
        normalized === '127.0.0.1' ||
        normalized === '::1' ||
        normalized === '[::1]';

    return loopback ? window.location.hostname : host;
}

/**
 * Configure Echo once from the Inertia shared props, so a prebuilt bundle connects to the
 * Reverb server of whichever machine serves it. `namespace: false` keeps event names
 * exactly as Laravel for Rust broadcasts them. Never receives REVERB_APP_SECRET.
 */
export function configureEchoFromProps(reverb: ReverbConfig | undefined): void {
    if (configured || typeof window === 'undefined' || !reverb?.key) {
        return;
    }

    const secure = reverb.scheme === 'https';

    configureEcho({
        broadcaster: 'reverb',
        namespace: false,
        key: reverb.key,
        wsHost: connectionHost(reverb.host),
        wsPort: reverb.port,
        wssPort: reverb.port,
        forceTLS: secure,
    });

    configured = true;
}
