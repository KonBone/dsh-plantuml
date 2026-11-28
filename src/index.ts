/**
 * Host half of @konbone/dsh-plantuml.
 *
 * The capability is entirely browser-side: the diagram renderer registers a
 * Markdown fence layer in the Web client. This inert plugin exists so the
 * Loader row mounts and the client half is discovered from the package.json
 * `dsh.client` declaration.
 */

export const name = 'plantuml'
export const inject: string[] = []

/** Host plugin body — this package contributes nothing host-side. */
export function apply(): void {}
