/**
 * Diagram-layer copy for every built-in client locale.
 *
 * Dictionaries are registered through `ctx.locale`, so the layer follows the
 * application language; the locale service requires English and Chinese
 * baselines, and Russian ships alongside them.
 */

/** Locale namespace owned by this plugin. */
export const LABEL_NS = 'plantuml'

/** One dictionary's keys; every locale must provide them all. */
export type LabelKey =
  | 'source'
  | 'diagram'
  | 'showSource'
  | 'showDiagram'
  | 'download'
  | 'downloadTitle'
  | 'errorPrefix'

/** Dictionaries keyed by locale id. */
export const COPY: Record<'en' | 'zh' | 'ru', Record<LabelKey, string>> = {
  en: {
    source: 'Source',
    diagram: 'Diagram',
    showSource: 'Show the PlantUML source',
    showDiagram: 'Show the rendered diagram',
    download: 'Download SVG',
    downloadTitle: 'Save the diagram as an SVG file',
    errorPrefix: 'PlantUML:',
  },
  zh: {
    source: '源码',
    diagram: '图表',
    showSource: '显示 PlantUML 源码',
    showDiagram: '显示渲染后的图表',
    download: '下载 SVG',
    downloadTitle: '将图表保存为 SVG 文件',
    errorPrefix: 'PlantUML：',
  },
  ru: {
    source: 'Источник',
    diagram: 'Диаграмма',
    showSource: 'Показать исходный текст PlantUML',
    showDiagram: 'Показать отрисованную диаграмму',
    download: 'Скачать SVG',
    downloadTitle: 'Сохранить диаграмму в файл SVG',
    errorPrefix: 'PlantUML:',
  },
}
