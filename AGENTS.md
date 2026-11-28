# AGENTS.md

Notes for maintainers and agents working on `@konbone/dsh-plantuml`.
Read this before changing the client half; most of it records behaviour that is
easy to break and hard to notice.

## What this repository is

One DSH bundle that renders PlantUML diagrams from Chat Markdown fences. The
scope is deliberately small: one browser layer, one inert Host row, no tool, no
Remote service, no Host state.

Target runtime: DSH `0.2.2-rc.5`, Web client. The bundle is a local, unpublished
package. It builds with `tsc` into `lib/types` and then `tsdown` into
`lib/index.js` and a scope-wrapped `lib/client.js`; `tests/*.spec.ts` run on `node:test`.

## Hard invariants

1. The diagram source never leaves the browser. Only the engine code is fetched
   from unpkg, and only once per page.
2. The layer renders unrelated fences unchanged. It is registered on the
   `conversation.chat.markdown.fence` slot, which dispatches every fence, so a
   component that swallows `children` breaks ordinary code blocks and the
   shipped `math`, `diff`, and `patch` layers.
3. Source recognition is by content (`@start…`), not by fence language, because
   DSH preserves the info string only for the slot while the rendered block has
   no language class.
4. The engine version is pinned. Changing it changes diagram output and must be
   deliberate.
5. Nothing is written to `localStorage`, `sessionStorage`, or IndexedDB.

## Layout

| File | Role |
|------|------|
| `src/index.ts` | Inert Host half: `name`, `inject`, `apply` so the Loader row mounts |
| `src/client/index.ts` | Browser plugin: fence layer, diagram view, toolbar, engine calls |
| `src/client/engine.ts` | Pinned engine URL, `@start` detection, SVG sanitizing, engine loading |
| `src/client/locales/index.ts` | Toolbar copy for English, Chinese, and Russian |
| `lib/index.js`, `lib/client.js` | Generated bundles served by DSH; never edited by hand and ignored by Git |
| `lib/types/` | tsc output consumed by tsdown; also ignored |
| `tests/*.spec.ts` | `node:test` suites for detection, sanitizing, locales, and the row face |
| `tsconfig.json`, `tsdown.config.ts` | TypeScript and bundler configuration |
| `cordis.patch.yml` | Inserts one inert Host row named `plantuml` |
| `package.json` | `dsh.bundle.patch`, `dsh.client`, exports, `files`, scripts |
| `locale/*.json` | Plugin Manager title and description per locale |
| `README.md` | User-facing documentation |

## Architecture

### Fence layer

`src/client/index.ts` calls `window.__ModuleLoader__.load({ id, factory })` with
the package name as the id. The factory returns `{ inject, apply }`; `apply`
registers one layer:

```ts
ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
  name: 'conversation.chat.markdown.fence',
  id: '@konbone/dsh-plantuml/fence/diagram',
  order: 100,
  locale: LABEL_NS,
}, (props) => h(Fence, { ...props, ctx })))
```

- The registration has **no `key`**, so the layer serves every dispatch. Every
  other language must fall through by rendering `props.children`.
- Register with a fresh `id`: a shipped id would replace that layer.
- `order: 100` nests the layer inside future fence decorators.
- Props come from `MarkdownDelegateFenceInfo`: `lang`, `code`, `streaming`,
  `meta`, plus `children` and the locale `t`.
- While `streaming` is true the layer returns `children`; rendering a partial
  diagram is wasted work and can show syntax errors mid-stream.
- The theme subscription is created with `ctx.on('theme/change', …)` inside a
  React effect, so switching Appearance re-renders diagrams without a reload.

### Engine

`src/client/engine.ts` loads `viz-global.js` (sets the global `Viz`), then
imports `plantuml.js` with a computed URL: `import(url)`. Keep the URL computed —
a literal import would make the bundler try to inline the TeaVM bundle.

`renderToString(lines, onSuccess, onError, { dark })` is callback-based; the
promise wrapper also normalizes the error to a string. A failed load clears the
cached promise, so a later diagram retries.

### SVG handling

The engine output is inserted with `dangerouslySetInnerHTML` after
`sanitizeSvg`, which strips `<script>` elements and inline `on*` handlers. The
engine paints an opaque background `<rect>` as the SVG's first child; a layout
effect sets its `fill` to `transparent` so `--shiki-background` shows through and
the diagram matches the code block exactly.

## Development workflow

### Build and install

```sh
npm install
npm run build        # tsc -> lib/types, tsdown -> lib/index.js and lib/client.js
npm test             # node --test
npm run check        # typecheck + tests
```

`lib/` is ignored by Git, so a fresh clone has no bundle and the loader fails on
a missing entry. Build before installing or toggling.

Then install the directory with **Plugins → Add plugin** or `plugin_manager`
(`action: install_bundle`, `target: <this directory>`), and refresh the page so
the browser loads `lib/client.js`. Host changes need a bundle toggle; browser
changes need a page refresh.

### Verify a change

1. `npm run check` and `npm run build`.
2. Install/toggle and confirm `application: applied`.
3. Refresh the page and send a message with a PlantUML fence; check the diagram,
   the source toggle, SVG download, an invalid diagram, and a theme switch.

## Pitfalls that already cost time

- **Bundle scope**: DSH serves client bundles as classic scripts, and all of
  them share one global lexical environment. A top-level `const COPY` (or any
  generic name) collides with the same name in another plugin's bundle and the
  whole entry fails with `Identifier 'COPY' has already been declared`. The
  tsdown client config wraps the bundle in `;(() => { … })();` via
  `banner`/`footer`; keep that wrapper, and prefer plugin-prefixed names for
  anything that must stay outside it.
- **`CSS` shadowing**: a local `const CSS` shadows the browser global for the
  whole factory scope. The styles constant is named `STYLES`.
- **Wildcard layer**: the registration deliberately omits `key`. Do not add
  `key: 'plantuml'` unless content detection is dropped too, or fences labelled
  `text` stop rendering.
- **Locale baselines**: the client locale service requires `en` and `zh`
  dictionaries. `tests/locales.spec.ts` keeps keys in sync.
- **Generated bundles**: editing `lib/*.js` is lost on the next build.
- **Engine pin**: `@plantuml/core` is a TeaVM build with a global runtime; do not
  replace it with a network render service without revisiting the privacy claim.

## Change checklist

- [ ] Unrelated fences still render as plain code blocks.
- [ ] Streaming messages show the code block, not a half-rendered diagram.
- [ ] Theme switch re-renders diagrams in the new palette.
- [ ] `npm run check` passes and the bundles were rebuilt.
- [ ] Locale copy updated in all three dictionaries and `locale/*.json`.
- [ ] Git status contains no generated files.
