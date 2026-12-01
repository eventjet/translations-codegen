import type { Catalog } from './catalog';
import { type EmitOptions, generate } from './generate';
import { compare } from './order';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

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
 *
 * The modules are written into a sibling directory and swapped in whole, so a write that fails
 * partway leaves the committed modules as they were rather than half old and half new. A sibling,
 * not a temporary directory, so both renames stay within one filesystem.
 */
export function writeModules(directory: string, modules: ReadonlyMap<string, string>): Bake {
    const parent = dirname(directory);
    mkdirSync(parent, { recursive: true });
    const existing = existsSync(directory) ? readdirSync(directory) : [];
    const pruned = existing.filter((entry) => !modules.has(entry)).toSorted(compare);
    // Not `mkdtemp`, whose owner-only mode the renamed directory would keep.
    const staging = join(parent, `.${basename(directory)}-staging-${randomUUID()}`);
    mkdirSync(staging);
    const previous = `${staging}-previous`;
    try {
        for (const [name, source] of modules) {
            writeFileSync(join(staging, name), source);
        }
        if (existsSync(directory)) {
            renameSync(directory, previous);
        }
        try {
            renameSync(staging, directory);
        } catch (error) {
            if (existsSync(previous)) {
                renameSync(previous, directory);
            }
            throw error;
        }
    } finally {
        rmSync(staging, { force: true, recursive: true });
        rmSync(previous, { force: true, recursive: true });
    }
    return { modules: [...modules.keys()], pruned };
}
