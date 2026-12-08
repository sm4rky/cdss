import { registerHooks } from 'node:module';

// Node's native test runner does not read Vite/TypeScript path aliases.
const sourceRoot = new URL('../src/', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      specifier.startsWith('@/') ? new URL(specifier.slice(2), sourceRoot).href : specifier,
      context,
    );
  },
});
