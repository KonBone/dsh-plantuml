/**
 * Browser half of @konbone/dsh-plantuml.
 *
 * The plugin contributes one layer to `conversation.chat.markdown.fence`, the
 * slot the Chat Markdown renderer dispatches for every fence. The layer reads
 * the fence body, and renders the blocks that start with a PlantUML `@start…`
 * directive as diagrams; every other fence renders its original code block
 * unchanged. Detecting by content keeps the renderer independent of the fence
 * language, so ```text and unlabelled blocks work too.
 *
 * Rendering happens locally in the browser. Only the pinned engine code is
 * fetched from unpkg; the diagram source never leaves the page.
 */

import {
  errorMessage,
  isPlantUmlSource,
  renderPlantUml,
  sanitizeSvg,
} from './engine.js'
import { COPY, LABEL_NS } from './locales/index.js'
import type { LabelKey } from './locales/index.js'

declare global {
  interface Window {
    /** DSH client module table: the bundle registers its factory through it. */
    __ModuleLoader__: {
      load(registration: { id: string, factory: (require: (id: string) => any) => unknown }): void
    }
  }
}

/** Owner props the fence layer receives from the Chat renderer. */
interface FenceProps {
  /** Lowercased fence language word (unused: detection is by content). */
  readonly lang?: string
  /** Fence body without the closing newline. */
  readonly code: string
  /** The surrounding message is still streaming. */
  readonly streaming?: boolean
  /** Rest of the info string, when present. */
  readonly meta?: string
  /** The plain code block the layer decorates or replaces. */
  readonly children?: unknown
  /** Translate function from the registration's locale namespace. */
  readonly t: (key: LabelKey) => string
}

/** Source plus the original code block, for the diagram view. */
interface DiagramProps {
  readonly source: string
  readonly children?: unknown
  readonly t: (key: LabelKey) => string
}

/** One engine attempt, tagged with the source and palette it belongs to. */
interface RenderState {
  readonly source?: string
  readonly dark?: boolean
  readonly svg?: string
  readonly error?: string
}

/** Minimal shape of the client services this plugin uses. */
interface ClientContext {
  readonly theme: {
    getTheme(): { readonly active: { readonly colorScheme: string } }
  }
  readonly locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
  }
  readonly slots: {
    inject(slot: string, callback: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
  }
  readonly on: (event: string, listener: (...args: unknown[]) => void) => () => void
  readonly effect: (callback: () => () => void, label?: string) => () => void
}

/** Save a rendered diagram as a standalone SVG file. */
function downloadSvg(svg: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'plantuml-diagram.svg'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

window.__ModuleLoader__.load({
  id: '@konbone/dsh-plantuml',
  factory(require: (id: string) => any) {
    const React = require('react')
    const h = React.createElement

    // The diagrams sit in the same surfaces as highlighted code, so they reuse
    // the Markdown code tokens instead of introducing a palette of their own.
    // The name stays STYLES: `CSS` would shadow the browser global.
    const STYLES = [
      '.dsh-plantuml{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));border-radius:var(--dsw-radius-md,8px);background:var(--shiki-background,var(--dsw-alias-markdown-code-block,#f6f8fa));overflow:auto}',
      '.dsh-plantuml-toolbar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-markdown-code-block-banner,var(--shiki-background,#f6f8fa))}',
      '.dsh-plantuml-label{flex:1;min-width:0;font:600 12px/18px var(--dsw-font-family,inherit);color:var(--shiki-foreground,var(--dsw-alias-label-secondary,#57606a));letter-spacing:.02em;text-transform:uppercase}',
      '.dsh-plantuml-btn{font:500 12px/18px var(--dsw-font-family,inherit);color:var(--dsw-alias-label-secondary,#57606a);background:transparent;border:.5px solid transparent;border-radius:var(--dsw-radius-sm,6px);padding:2px 8px;cursor:pointer}',
      '.dsh-plantuml-btn:hover{color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}',
      '.dsh-plantuml-btn:focus-visible{outline:1.5px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#0969da));outline-offset:1px}',
      '.dsh-plantuml-canvas{display:flex;justify-content:center;padding:12px;color:var(--shiki-foreground,var(--dsw-alias-label-primary,#1f2328))}',
      '.dsh-plantuml-canvas svg{max-width:100%;height:auto;background:transparent}',
      '.dsh-plantuml-error{box-sizing:border-box;margin:0;padding:8px 12px;color:var(--dsw-alias-state-error-primary,#cf222e);font:500 12px/18px var(--dsw-font-family,inherit);white-space:pre-wrap;overflow-wrap:anywhere}',
    ].join('')

    /**
     * Track the active color scheme through `ctx.theme`, re-rendering a diagram
     * when the user switches between light and dark.
     */
    function useDarkColorScheme(ctx: ClientContext): boolean {
      const read = (): boolean => {
        try {
          return ctx.theme.getTheme().active.colorScheme === 'dark'
        } catch {
          return false
        }
      }
      const [dark, setDark] = React.useState(read)
      React.useEffect(() => {
        setDark(read())
        return ctx.on('theme/change', () => setDark(read()))
      }, [])
      return dark
    }

    /**
     * One diagram: render the source, then show either the SVG or the source
     * toggle. The plain code block stays visible while the engine loads, on
     * error, and while the source mode is selected.
     */
    function Diagram(props: DiagramProps & { readonly ctx: ClientContext }): unknown {
      const { source, children, t, ctx } = props
      const dark = useDarkColorScheme(ctx)
      const [state, setState] = React.useState({})
      const [showSource, setShowSource] = React.useState(false)
      const canvas = React.useRef(null)

      React.useEffect(() => {
        let live = true
        setState({})
        renderPlantUml(source, dark).then(
          (svg) => {
            if (live) setState({ source, dark, svg: sanitizeSvg(svg) })
          },
          (error: unknown) => {
            if (live) setState({ source, dark, error: errorMessage(error) })
          },
        )
        return () => {
          live = false
        }
      }, [source, dark])

      // The engine paints an opaque background rect as the SVG's first child.
      // Neutralize it so the code-block background shows through and matches
      // the surrounding theme exactly.
      React.useLayoutEffect(() => {
        const rect = canvas.current?.querySelector('svg > rect[x="0"][y="0"]')
        if (rect !== null && rect !== undefined) rect.setAttribute('fill', 'transparent')
      }, [state.svg])

      // A palette or source change invalidates the previous result before the
      // effect runs, so a stale SVG is never shown in the wrong theme.
      const ready = state.source === source && state.dark === dark
      const svg = ready ? state.svg : undefined

      // Loading: keep the original code block visible, no chrome yet.
      if (svg === undefined && (ready ? state.error : undefined) === undefined) return children

      const error = ready ? state.error : undefined
      const showDiagram = svg !== undefined && !showSource

      return h(React.Fragment, null,
        (showSource || error !== undefined) ? children : null,
        h('div', { className: 'dsh-plantuml', key: 'diagram' },
          h('div', { className: 'dsh-plantuml-toolbar', key: 'toolbar' },
            h('span', { className: 'dsh-plantuml-label', key: 'label' }, 'PlantUML'),
            svg !== undefined
              ? h('button', {
                  type: 'button',
                  className: 'dsh-plantuml-btn',
                  key: 'toggle',
                  title: showSource ? t('showDiagram') : t('showSource'),
                  onClick: () => setShowSource((value: boolean) => !value),
                }, showSource ? t('diagram') : t('source'))
              : null,
            svg !== undefined
              ? h('button', {
                  type: 'button',
                  className: 'dsh-plantuml-btn',
                  key: 'download',
                  title: t('downloadTitle'),
                  onClick: () => downloadSvg(svg),
                }, t('download'))
              : null,
          ),
          error !== undefined
            ? h('div', { className: 'dsh-plantuml-error', key: 'error' }, `${t('errorPrefix')} ${error}`)
            : showDiagram
              ? h('div', {
                  className: 'dsh-plantuml-canvas',
                  key: 'canvas',
                  ref: canvas,
                  dangerouslySetInnerHTML: { __html: svg },
                })
              : null,
        ),
      )
    }

    /** Fence layer: forward unrelated fences untouched. */
    function Fence(props: FenceProps & { readonly ctx: ClientContext }): unknown {
      const source = props.code.replace(/\s+$/, '')
      if (props.streaming === true || !isPlantUmlSource(source)) return props.children
      return h(Diagram, { source, children: props.children, t: props.t, ctx: props.ctx })
    }

    /**
     * Register the layer. The Host row and this browser half share the
     * `@konbone/dsh-plantuml` id.
     * @param ctx - client plugin context.
     */
    function apply(ctx: ClientContext): void {
      ctx.effect(() => ctx.locale.register(LABEL_NS, COPY), 'plantuml: copy')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.textContent = STYLES
        style.dataset.plantuml = ''
        document.head.appendChild(style)
        return () => style.remove()
      }, 'plantuml: styles')

      ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
        name: 'conversation.chat.markdown.fence',
        id: '@konbone/dsh-plantuml/fence/diagram',
        order: 100,
        locale: LABEL_NS,
      }, (props: FenceProps) => h(Fence, { ...props, ctx })))
    }

    return {
      inject: ['slots', 'locale', 'theme'],
      apply,
    }
  },
})
