import { mergeConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import normalConfig from './vite.config.js';
// Separate build: the read-only test observer is NEVER in the production site.
export default env => mergeConfig(normalConfig(env), {
    build: {
        outDir: '.stage-test-dist', manifest: true,
        rollupOptions: { preserveEntrySignatures: 'exports-only', input: {
            index: fileURLToPath(new URL('./index.html', import.meta.url)),
            stageObserver: fileURLToPath(new URL('./tests/stages/browserObserver.ts', import.meta.url)),
            thumbnailTool: fileURLToPath(new URL('./tests/stages/thumbnailEntry.ts', import.meta.url)),
        } },
    },
});
