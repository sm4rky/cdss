import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';

// Node's native test runner does not read Vite/TypeScript path aliases.
const sourceRoot = new URL('../src/', import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@/')) return nextResolve(specifier, context);
    const target = new URL(specifier.slice(2), sourceRoot);
    const resolved = [
      target,
      new URL(`${target.href}.ts`),
      new URL(`${target.href}.tsx`),
    ].find((candidate) => existsSync(candidate));
    return nextResolve((resolved ?? target).href, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(sourceRoot.href) || !url.endsWith('.tsx'))
      return nextLoad(url, context);
    // Reuse the installed TypeScript compiler for JSX; production still builds with Vite.
    const { outputText } = ts.transpileModule(
      readFileSync(new URL(url), 'utf8'),
      {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2023,
        },
        fileName: new URL(url).pathname,
      },
    );
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
