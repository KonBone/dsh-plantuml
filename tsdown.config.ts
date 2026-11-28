import { defineConfig } from 'tsdown'

/** Host and browser bundles built from the tsc output in `lib/types`. */
export default defineConfig([
  {
    name: '@konbone/dsh-plantuml',
    entry: ['lib/types/index.js'],
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    dts: false,
    clean: false,
    fixedExtension: false,
  },
  {
    name: '@konbone/dsh-plantuml/client',
    entry: { client: 'lib/types/client/index.js' },
    outDir: 'lib',
    // DSH concatenates several client bundles into one classic script, so the
    // browser half must not leak top-level declarations into that shared scope.
    format: ['esm'],
    platform: 'browser',
    target: 'es2024',
    banner: { js: ';(() => {' },
    footer: { js: '})();' },
    dts: false,
    clean: false,
    fixedExtension: false,
  },
])
