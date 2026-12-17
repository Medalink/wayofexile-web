import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';

export default defineConfig({
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/css/warmap.css', 'resources/js/warmap/main.js'],
            refresh: true,
        }),
    ],
    resolve: {
        preserveSymlinks: true,
    },
    server: {
        host: '0.0.0.0',
        watch: {
            ignored: ['**/storage/framework/views/**'],
        },
    },
});
