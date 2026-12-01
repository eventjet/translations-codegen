/** Code-unit order, which unlike `localeCompare` is the same on every machine that runs the generator. */
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const byFirst = (a: readonly [string, unknown], b: readonly [string, unknown]): number => compare(a[0], b[0]);
