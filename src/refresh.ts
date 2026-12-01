import { readModules, writeModules } from './bake';
import type { Catalog } from './catalog';
import { type EmitOptions, generate } from './generate';

/** The app does not compile against upstream's modules, so nothing was written. */
interface Rejected {
    readonly type: 'rejected';
    /** The type errors upstream's modules cause, as `tsc` prints them. */
    readonly errors: readonly string[];
}

interface Refreshed {
    readonly type: 'refreshed';
    /** The modules whose text upstream changed. Empty means the committed bake was already current. */
    readonly changed: readonly string[];
    /**
     * The modules upstream no longer names. That is a namespace that is gone, or one whose module
     * moved between `.ts` and `.tsx` because it gained its first markup placeholder or lost its last
     * — leaving the old file would leave the app importing whichever of the two the bundler resolves
     * first.
     */
    readonly pruned: readonly string[];
}

type Refresh = Rejected | Refreshed;

/**
 * Rewrites the directory with upstream's modules wherever the app still compiles against them. What
 * decides is the app's own type check, not a comparison of the two bakes: a key no code reads can go,
 * and a key or a namespace can arrive, without holding back a reword.
 *
 * `typeErrors` is handed the modules a refresh would write and returns what the app's type check says
 * about them.
 */
export async function refreshBake(
    directory: string,
    catalog: Catalog,
    options: EmitOptions,
    typeErrors: (modules: ReadonlyMap<string, string>) => readonly string[],
): Promise<Refresh> {
    const committed = readModules(directory);
    const fetched = await generate(catalog, null, options);
    const changed = [...fetched].filter(([name, source]) => committed.get(name) !== source).map(([name]) => name);
    const unchanged = changed.length === 0 && committed.size === fetched.size;
    if (unchanged) {
        return { changed, pruned: [], type: 'refreshed' };
    }
    const errors = typeErrors(fetched);
    if (errors.length > 0) {
        return { errors, type: 'rejected' };
    }
    const { pruned } = writeModules(directory, fetched);
    return { changed, pruned, type: 'refreshed' };
}
