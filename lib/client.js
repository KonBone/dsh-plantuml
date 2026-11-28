// @konbone/dsh-plantuml — browser half.
// Renders PlantUML diagrams in the chat. The DSH markdown renderer discards
// the ```plantuml info string (unknown languages render as a generic "Code
// block" with no `language-` class), so we detect PlantUML by its content:
// code blocks whose source starts with a PlantUML @start directive.
//
// Theme: dark mode is read from <body data-ds-dark-theme> and forwarded to the
// engine as `dark`; the diagram background is `var(--shiki-background)`, the
// same background DSH uses for syntax-highlighted code blocks.
window.__ModuleLoader__.load({
	id: "@konbone/dsh-plantuml",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		// --- Configuration ---------------------------------------------------
		const ENGINE_VERSION = "1.2026.10";
		const CDN = "https://unpkg.com/@plantuml/core@" + ENGINE_VERSION;
		const SCAN_DEBOUNCE_MS = 220;
		const RENDERED_ATTR = "data-plantuml-rendered";

		// PlantUML diagrams are identified by their @start directive. `@startuml`
		// is the universal form; the rest are concrete diagram kinds.
		const PLANTUML_START =
			/^\s*@start(uml|mindmap|gantt|wbs|json|yaml|ditaa|salt|flow|wire|board|chronology|creole|latex|nwdiag|archimate|ebnf|jcckit|math)\b/i;

		function isPlantUmlSource(text) {
			return PLANTUML_START.test(text);
		}

		// DSH dark theme is signalled by the body attribute `data-ds-dark-theme`.
		function isDarkTheme() {
			return !!document.body && document.body.hasAttribute("data-ds-dark-theme");
		}

		// --- Engine loading ---------------------------------------------------
		let enginePromise = null;

		function loadVizGlobal() {
			return new Promise((resolve, reject) => {
				if (typeof window.Viz === "object" && typeof window.Viz.instance === "function") {
					return resolve();
				}
				const existing = document.querySelector("script[data-plantuml-viz]");
				if (existing) {
					existing.addEventListener("load", () => resolve(), { once: true });
					existing.addEventListener("error", () => reject(new Error("PlantUML viz-global.js failed to load")), { once: true });
					return;
				}
				const script = document.createElement("script");
				script.src = CDN + "/viz-global.js";
				script.dataset.plantumlViz = "";
				script.async = false;
				script.onload = () => resolve();
				script.onerror = () => reject(new Error("PlantUML viz-global.js failed to load"));
				document.head.appendChild(script);
			});
		}

		function ensureEngine() {
			if (!enginePromise) {
				enginePromise = (async () => {
					await loadVizGlobal();
					const mod = await import(CDN + "/plantuml.js");
					if (typeof mod.renderToString !== "function") {
						throw new Error("PlantUML renderToString is missing from the engine bundle");
					}
					return mod;
				})().catch((error) => {
					enginePromise = null; // allow a later block to retry
					throw error;
				});
			}
			return enginePromise;
		}

		function renderPlantUml(source, dark) {
			return ensureEngine().then(
				(engine) =>
					new Promise((resolve, reject) => {
						engine.renderToString(
							source.split(/\r?\n/),
							(svg) => resolve(String(svg)),
							(message) => reject(new Error(String(message || "PlantUML render failed"))),
							{ dark: dark === true }
						);
					})
			);
		}

		// --- DOM helpers -------------------------------------------------------
		function isStreaming(el) {
			return el.closest("[data-streaming]") !== null;
		}

		function sourceOf(codeEl) {
			return (codeEl.textContent || "").replace(/\s+$/, "");
		}

		/** Strip <script> tags from the self-generated SVG before innerHTML. */
		function sanitizeSvg(svg) {
			return svg.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
		}

		function makeButton(text, title) {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "dsh-plantuml-btn";
			button.textContent = text;
			if (title) button.title = title;
			return button;
		}

		function insertDiagram(wrapper, contentEl, svg) {
			const container = document.createElement("div");
			container.className = "dsh-plantuml-diagram";
			container.setAttribute(RENDERED_ATTR, "");

			const toolbar = document.createElement("div");
			toolbar.className = "dsh-plantuml-toolbar";

			const label = document.createElement("span");
			label.className = "dsh-plantuml-label";
			label.textContent = "PlantUML";

			const toggleBtn = makeButton("Источник", "Переключить между диаграммой и исходным текстом");
			const downloadBtn = makeButton("Скачать SVG", "Сохранить диаграмму как SVG");

			toolbar.append(label, toggleBtn, downloadBtn);

			const svgWrap = document.createElement("div");
			svgWrap.className = "dsh-plantuml-svg";
			svgWrap.innerHTML = sanitizeSvg(svg);

			// The engine's dark/light mode paints an opaque background rect as the
			// first child of <svg>. Neutralize it so the container's
			// `--shiki-background` shows through and matches the code block exactly.
			const backgroundRect = svgWrap.querySelector('svg > rect[x="0"][y="0"]');
			if (backgroundRect) backgroundRect.setAttribute("fill", "transparent");

			container.append(toolbar, svgWrap);
			wrapper.insertBefore(container, contentEl.nextSibling);
			contentEl.style.display = "none";

			toggleBtn.addEventListener("click", () => {
				const showingSource = contentEl.style.display !== "none";
				contentEl.style.display = showingSource ? "none" : "";
				svgWrap.style.display = showingSource ? "" : "none";
				toggleBtn.textContent = showingSource ? "Источник" : "Диаграмма";
			});

			downloadBtn.addEventListener("click", () => {
				const blob = new Blob([svg], { type: "image/svg+xml" });
				const url = URL.createObjectURL(blob);
				const anchor = document.createElement("a");
				anchor.href = url;
				anchor.download = "diagram.svg";
				document.body.appendChild(anchor);
				anchor.click();
				anchor.remove();
				setTimeout(() => URL.revokeObjectURL(url), 1000);
			});
		}

		function insertError(wrapper, error) {
			let note = wrapper.querySelector(":scope > .dsh-plantuml-error");
			if (!note) {
				note = document.createElement("div");
				note.className = "dsh-plantuml-error";
				wrapper.insertBefore(note, wrapper.firstChild);
			}
			const message = error && error.message ? error.message : String(error);
			note.textContent = "PlantUML: " + message;
		}

		// Dedupe: code element -> { source, dark } of the last render, so a
		// theme switch (dark <-> light) re-renders without a source change.
		const processed = new WeakMap();

		function processBlock(codeEl) {
			if (isStreaming(codeEl)) return; // wait until the assistant node settles
			const source = sourceOf(codeEl);
			if (!isPlantUmlSource(source)) return;
			const dark = isDarkTheme();
			const prev = processed.get(codeEl);
			if (prev !== undefined && prev.source === source && prev.dark === dark) return;

			const contentEl = codeEl.closest("[data-code-block-content]");
			if (!contentEl) return;
			const wrapper = contentEl.parentElement;
			if (!wrapper) return;

			processed.set(codeEl, { source, dark });

			renderPlantUml(source, dark)
				.then((svg) => {
					if (sourceOf(codeEl) !== source || isDarkTheme() !== dark) return; // stale
					const stale = wrapper.querySelector(":scope > .dsh-plantuml-diagram");
					if (stale) stale.remove();
					const staleError = wrapper.querySelector(":scope > .dsh-plantuml-error");
					if (staleError) staleError.remove();
					insertDiagram(wrapper, contentEl, svg);
				})
				.catch((error) => {
					if (sourceOf(codeEl) !== source) return;
					insertError(wrapper, error);
				});
		}

		function scan(root) {
			// The info string is not preserved in the DOM, so match any code block
			// and decide by content.
			const codes = root.querySelectorAll("[data-code-block-content] code");
			for (const codeEl of codes) processBlock(codeEl);
		}

		// --- Styles -------------------------------------------------------------
		const CSS = [
			".dsh-plantuml-diagram{box-sizing:border-box;margin:10px 0 4px;border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));border-radius:var(--dsw-radius-md,8px);background:var(--shiki-background,var(--dsw-alias-markdown-code-block,#f6f8fa));overflow:auto}",
			".dsh-plantuml-toolbar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));background:var(--dsw-alias-markdown-code-block-banner,var(--shiki-background,#f6f8fa))}",
			".dsh-plantuml-label{flex:1;min-width:0;font:600 12px/18px var(--dsw-font-family,inherit);color:var(--shiki-foreground,var(--dsw-alias-label-secondary,#57606a));letter-spacing:.02em;text-transform:uppercase}",
			".dsh-plantuml-btn{font:500 12px/18px var(--dsw-font-family,inherit);color:var(--dsw-alias-label-secondary,#57606a);background:transparent;border:.5px solid transparent;border-radius:var(--dsw-radius-sm,6px);padding:2px 8px;cursor:pointer}",
			".dsh-plantuml-btn:hover{color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}",
			".dsh-plantuml-btn:focus-visible{outline:1.5px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#0969da));outline-offset:1px}",
			".dsh-plantuml-svg{display:flex;justify-content:center;padding:12px;color:var(--shiki-foreground,var(--dsw-alias-label-primary,#1f2328))}",
			".dsh-plantuml-svg svg{max-width:100%;height:auto;background:transparent}",
			".dsh-plantuml-error{box-sizing:border-box;margin:10px 0 4px;padding:8px 12px;border:.5px solid var(--dsw-alias-state-error-primary,#cf222e);border-radius:var(--dsw-radius-md,8px);background:rgba(207,34,46,.06);color:var(--dsw-alias-state-error-primary,#cf222e);font:500 12px/18px var(--dsw-font-family,inherit);white-space:pre-wrap;overflow-wrap:anywhere}"
		].join("");

		// --- Cordis plugin --------------------------------------------------------
		function apply(ctx) {
			ctx.effect(() => {
				const style = document.createElement("style");
				style.textContent = CSS;
				document.head.appendChild(style);
				return () => style.remove();
			}, "dsh-plantuml: styles");

			ctx.effect(() => {
				let observer = null;
				let timer = null;

				const scheduleScan = () => {
					if (timer !== null) clearTimeout(timer);
					timer = setTimeout(() => {
						timer = null;
						scan(document);
					}, SCAN_DEBOUNCE_MS);
				};

				scan(document);

				// Observe document.body including its own attributes, so toggling
				// `data-ds-dark-theme` (theme switch) triggers a re-render.
				const root = document.body || document.documentElement;
				if (root && typeof MutationObserver !== "undefined") {
					observer = new MutationObserver(scheduleScan);
					observer.observe(root, {
						childList: true,
						subtree: true,
						characterData: true,
						attributes: true
					});
				}

				return () => {
					if (observer) observer.disconnect();
					if (timer !== null) clearTimeout(timer);
				};
			}, "dsh-plantuml: renderer");
		}

		exports.apply = apply;
		exports.inject = [];
		return module.exports;
	}
});
