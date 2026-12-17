// Node 24 test adapter. Match Vite/tsconfig: linked Stage Kit uses the HOST Babylon.
// No extra test dependency; no browser application hook is installed.
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
registerHooks({
    resolve(specifier, context, next) {
        if (specifier === '@aya/stage-kit') {
            return next(new URL('../hyppolite-publication-aya/packages/stage-kit/src/index.ts', root).href, context);
        }
        if (specifier === '@babylonjs/core' || specifier.startsWith('@babylonjs/core/')) {
            const subpath = specifier === '@babylonjs/core' ? 'index' : specifier.slice('@babylonjs/core/'.length);
            return next(new URL(`node_modules/@babylonjs/core/${subpath}${subpath.endsWith('.js') ? '' : '.js'}`, root).href, context);
        }
        try { return next(specifier, context); }
        catch (error) {
            if (specifier.startsWith('.') && context.parentURL) {
                for (const suffix of ['.ts', '/index.ts']) {
                    const url = new URL(specifier + suffix, context.parentURL);
                    if (existsSync(fileURLToPath(url))) return next(url.href, context);
                }
            }
            throw error;
        }
    },
    load(url, context, next) {
        const result = next(url, context);
        if (url.endsWith('.ts')) return {
            ...result, format: 'module',
            source: stripTypeScriptTypes(String(result.source), { mode: 'transform', sourceUrl: url }),
        };
        return result;
    },
});
