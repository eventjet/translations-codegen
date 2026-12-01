import type { Catalog } from './catalog';
import { type EmitOptions, generate } from './generate';
import { compare } from './order';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Bake {
    readonly modules: readonly string[];
    readonly pruned: readonly string[];
}

export async function bake(
    directory: string,
    catalog: Catalog,
    draft: string | null,
    options: EmitOptions,
): Promise<Bake> {
    return writeModules(directory, await generate(catalog, draft, options));
}

/** The modules the app committed, keyed the way `generate` keys the ones it emits. */
export function readModules(directory: string): ReadonlyMap<string, string> {
    return new Map(readdirSync(directory).map((entry) => [entry, readFileSync(join(directory, entry), 'utf8')]));
}

/**
 * Makes the directory hold exactly what the catalog says and nothing else. A namespace that was
 * renamed or deleted loses its module here — leaving it would leave a ghost that still type-checks
 * — which is why nothing hand-written may live in this directory.
 */
export function writeModules(directory: string, modules: ReadonlyMap<string, string>): Bake {
    mkdirSync(directory, { recursive: true });
    const pruned = readdirSync(directory)
        .filter((entry) => !modules.has(entry))
        .sort(compare);
    for (const entry of pruned) {
        rmSync(join(directory, entry), { recursive: true });
    }
    for (const [name, source] of modules) {
        writeFileSync(join(directory, name), source);
    }
    return { modules: [...modules.keys()], pruned };
}
