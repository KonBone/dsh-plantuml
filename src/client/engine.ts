/**
 * PlantUML engine access and source recognition.
 *
 * The engine is a TeaVM build of PlantUML published as an ES module, with a
 * global `Viz` runtime (`viz-global.js`) loaded first. It runs in the browser:
 * the diagram source never leaves the page, only the engine code is fetched
 * once from unpkg. The version is pinned so a rendering change is deliberate.
 */

/** PlantUML engine release loaded from unpkg. */
export const ENGINE_VERSION = '1.2026.10'

/** Base URL of the pinned engine files. */
export const ENGINE_CDN = `https://unpkg.com/@plantuml/core@${ENGINE_VERSION}`

/**
 * A diagram starts with one of PlantUML's `@start…` directives. The renderer
 * does not rely on the fence language, so any code block can qualify.
 */
const START_DIRECTIVE =
  /^\s*@start(uml|mindmap|gantt|wbs|json|yaml|ditaa|salt|flow|wire|board|chronology|creole|latex|nwdiag|archimate|ebnf|jcckit|math)\b/i

/** Minimal shape of the engine module we consume. */
export interface PlantUmlEngine {
  /**
   * Render one diagram.
   * @param lines - source split into lines.
   * @param onSuccess - receives the SVG document.
   * @param onError - receives the engine's error message.
   * @param options - `dark` selects the engine's dark palette.
   */
  renderToString(
    lines: readonly string[],
    onSuccess: (svg: string) => void,
    onError: (message: unknown) => void,
    options: { readonly dark: boolean },
  ): void
}

let enginePromise: Promise<PlantUmlEngine> | null = null

/**
 * Test whether a code block is a PlantUML diagram.
 * @param text - fence body.
 * @returns true when the body starts with a PlantUML `@start…` directive.
 */
export function isPlantUmlSource(text: string): boolean {
  return START_DIRECTIVE.test(text)
}

/**
 * Turn an unknown thrown value into a short message.
 * @param error - caught value.
 * @returns human-readable text.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * Remove executable markup from the engine's output before it reaches
 * `innerHTML`. The SVG is generated locally, but the diagram source is model
 * output, so script elements and event-handler attributes are not trusted.
 * @param svg - SVG document produced by the engine.
 * @returns the same document without scripts and inline handlers.
 */
export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<\/?script\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/gi, '')
}

/** Whether the global `Viz` runtime from `viz-global.js` is ready. */
function vizReady(): boolean {
  const viz = (window as unknown as { Viz?: { instance?: unknown } }).Viz
  return typeof viz === 'object' && viz !== null && typeof viz.instance === 'function'
}

/**
 * Load `viz-global.js` once. The engine's ES module expects this global, and
 * the `<script>` element doubles as the de-duplication marker across mounts.
 * @returns completion of the script load.
 */
function loadVizGlobal(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (vizReady()) {
      resolve()
      return
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-plantuml-viz]')
    if (existing !== null) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('PlantUML engine failed to load (viz-global.js)')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = `${ENGINE_CDN}/viz-global.js`
    script.dataset.plantumlViz = ''
    script.async = false
    script.addEventListener('load', () => resolve(), { once: true })
    script.addEventListener('error', () => reject(new Error('PlantUML engine failed to load (viz-global.js)')), { once: true })
    document.head.appendChild(script)
  })
}

/** Import the engine module; a computed URL keeps the bundler out of it. */
function importEngine(url: string): Promise<PlantUmlEngine> {
  return import(url) as Promise<PlantUmlEngine>
}

/**
 * Resolve the engine module, loading `viz-global.js` first. A failed load
 * clears the cached promise so a later diagram can retry.
 * @returns the engine module.
 */
function ensureEngine(): Promise<PlantUmlEngine> {
  if (enginePromise === null) {
    enginePromise = (async () => {
      await loadVizGlobal()
      const module = await importEngine(`${ENGINE_CDN}/plantuml.js`)
      if (typeof module.renderToString !== 'function') {
        throw new Error('PlantUML engine bundle has no renderToString export')
      }
      return module
    })().catch((error: unknown) => {
      enginePromise = null
      throw error
    })
  }
  return enginePromise
}

/**
 * Render a diagram locally.
 * @param source - PlantUML source.
 * @param dark - whether the active theme is dark.
 * @returns the rendered SVG document.
 */
export function renderPlantUml(source: string, dark: boolean): Promise<string> {
  return ensureEngine().then((engine) => new Promise<string>((resolve, reject) => {
    engine.renderToString(
      source.split(/\r?\n/),
      (svg) => resolve(String(svg)),
      (message) => reject(new Error(errorMessage(message) || 'PlantUML render failed')),
      { dark },
    )
  }))
}
