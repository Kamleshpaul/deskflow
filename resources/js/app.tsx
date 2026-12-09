import '../css/app.css';
import './lib/echo';
import { createInertiaApp, router } from '@inertiajs/react';

void createInertiaApp({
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
        color: '#0f766e',
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}
