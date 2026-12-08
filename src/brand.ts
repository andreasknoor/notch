/** Name and tagline are brand, not interface text: they are the same in every language. */
export const TAGLINE = 'Count what matters.'

declare const __APP_VERSION__: string
/** major.minor from package.json, filled in at build time */
export const VERSION = __APP_VERSION__
