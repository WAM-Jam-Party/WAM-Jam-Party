// Lets node load the vendored director code, whose TypeScript imports have no extension (a bundler resolves
// them; node does not): a relative import that is not found is tried again with ".ts".
import { registerHooks } from 'node:module'

registerHooks({
    resolve(specifier, context, next) {
        try {
            return next(specifier, context)
        } catch (error) {
            if (!specifier.startsWith('.') || specifier.endsWith('.ts')) throw error
            return next(`${specifier}.ts`, context)
        }
    },
})
