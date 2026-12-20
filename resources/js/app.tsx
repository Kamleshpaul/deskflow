import '../css/app.css';
import { configureEchoFromProps } from './lib/echo';
import { createInertiaApp, router } from '@inertiajs/react';
import { createRoot } from 'react-dom/client';

import type { SharedProps } from './types/auth';

void createInertiaApp<SharedProps>({
    serverHead: true,
    // Page titles arrive as `<Head title="Members" />` (or from the server head); the
    // browser tab always reads "Members · DeskFlow".
    title: (title) => {
        if (!title) {
            return 'DeskFlow';
        }

        return title === 'DeskFlow' || title.endsWith(' · DeskFlow') ? title : `${title} · DeskFlow`;
    },
    progress: {
        color: 'var(--primary)',
    },
    setup({ el, App, props }) {
        // Shared props arrive before the first render, so Echo is ready for the realtime hooks.
        configureEchoFromProps(props.initialPage.props.reverb);

        if (!el) {
            return <App {...props} />;
        }

        createRoot(el).render(<App {...props} />);
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
