import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Separate build of the VirtualCam director's receiver page (T23), served by its local receiver service
 * (`npm run receiver`) from `src/direction/regie/dist-receiver/`, where the service looks for it.
 * The same build as the director's own `vite.receiver.config.ts`: no BabylonJS scene, no régie code, never
 * served by WAM's dev server.
 */
export default defineConfig({
  root: fileURLToPath(new URL('./src/direction/regie/src/receiver/', import.meta.url)),
  base: './',
  cacheDir: fileURLToPath(new URL('./node_modules/.vite-receiver', import.meta.url)),
  build: {
    outDir: fileURLToPath(new URL('./src/direction/regie/dist-receiver/', import.meta.url)),
    emptyOutDir: true,
    // Inline-free output: the service's Content-Security-Policy allows same-origin scripts only.
    modulePreload: { polyfill: false },
  },
});
