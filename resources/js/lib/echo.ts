import { configureEcho } from '@laravel/echo-react';

// Reverb speaks the Pusher protocol; the server address comes from VITE_REVERB_* in .env.
// `namespace: false` keeps event names exactly as Laravel for Rust broadcasts them.
configureEcho({
    broadcaster: 'reverb',
    namespace: false,
});
