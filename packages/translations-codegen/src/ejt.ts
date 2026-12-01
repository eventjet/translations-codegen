import type { Catalog } from './catalog';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';

/** 64 MiB: one JSON line carrying every key in every locale, which outgrows the 1 MB default. */
const MAX_OUTPUT = 67_108_864;
/** How much of an unreadable stdout an error quotes. */
const QUOTED_OUTPUT = 200;

/**
 * Every object here is loose, because the payload carries more than the emitter reads — `languages`
 * and `baseBranch` at the top, a description per placeholder — and dropping those would change what
 * a read returns.
 */
const placeholderSchema = z.discriminatedUnion('type', [
    z.looseObject({ type: z.enum(['text', 'number', 'integer', 'markup', 'dateTime']) }),
    z.looseObject({ cases: z.array(z.string()), exhaustive: z.boolean().optional(), type: z.literal('select') }),
]);

const namespacesSchema = z.record(
    z.string(),
    z.looseObject({
        keys: z.record(
            z.string(),
            z.looseObject({
                description: z.string(),
                placeholders: z.record(z.string(), placeholderSchema).optional(),
                translations: z.record(z.string(), z.string()),
            }),
        ),
    }),
);

/**
 * What `ejt --json` prints: a failure carries `message` and no `namespaces`, and a success the
 * reverse. The namespaces stay unknown here, so a success whose catalog is unreadable gets an error
 * of its own rather than reading as a payload `ejt` never writes.
 */
const payloadSchema = z.discriminatedUnion('ok', [
    z.looseObject({
        draft: z.string().nullish(),
        namespaces: z.unknown().optional(),
        ok: z.literal(true),
    }),
    z.looseObject({
        details: z.looseObject({ hint: z.string().optional() }).optional(),
        message: z.string().optional(),
        ok: z.literal(false),
    }),
]);

type Payload = z.infer<typeof payloadSchema>;

/**
 * Where `ejt` is and what it runs with. The standalone codegen takes the developer's own binary off
 * `PATH` and lets it find a credential through `gh`; the production build downloads one and hands it
 * a token, because neither `gh` nor a logged-in developer exists there.
 */
interface Ejt {
    readonly binary: string;
    readonly environment: Readonly<Record<string, string>>;
}

const ON_PATH: Ejt = { binary: 'ejt', environment: {} };

/**
 * The whole app in one call, because `ejt` reads through a clone with a 10-second freshness window,
 * so a key-by-key read can straddle two commits and assemble a catalog that never existed. Network
 * and credentials, and nothing else: everything downstream of here is a pure function.
 */
export function readCatalog(app: string, draft: string | null, ejt: Ejt = ON_PATH): Catalog {
    const read = ['--json', 'get', 'catalog', '--app', app];
    return toCatalog(app, run(draft === null ? read : [...read, '--draft', draft], ejt), draft);
}

/** What the read decides once the bytes are in hand, which is everything a test can reach. */
export function toCatalog(app: string, stdout: string, requested: string | null): Catalog {
    const payload = parse(stdout);
    if (!payload.ok) {
        throw new Error(`ejt: ${[payload.message, payload.details?.hint].filter(isText).join(' — ')}`);
    }
    // The header the bake writes names the source `ejt` reports, so the two disagreeing would let it
    // claim a source nothing was read from.
    const source = payload.draft ?? null;
    if (source !== requested) {
        throw new Error(`ejt read ${named(source)}, but ${named(requested)} was asked for`);
    }
    // An app's data directory always holds at least one namespace — upstream validation refuses an
    // app without one — so an empty map is a read that went wrong, and baking it would prune every
    // module.
    if (typeof payload.namespaces !== 'object' || payload.namespaces === null || isEmpty(payload.namespaces)) {
        throw new Error(`ejt returned a catalog with no namespaces for the app ${app}`);
    }
    const namespaces = namespacesSchema.safeParse(payload.namespaces);
    if (!namespaces.success) {
        throw new Error(`ejt returned a catalog this bake cannot read: ${z.prettifyError(namespaces.error)}`);
    }
    return { namespaces: namespaces.data };
}

function run(args: readonly string[], ejt: Ejt): string {
    try {
        return execFileSync(ejt.binary, args, {
            encoding: 'utf8',
            env: { ...process.env, ...ejt.environment },
            maxBuffer: MAX_OUTPUT,
        });
    } catch (error) {
        if (!(error instanceof Error)) {
            throw error;
        }
        if ('code' in error && error.code === 'ENOENT') {
            throw new Error('ejt is not on PATH — install it from eventjet/eventjet-translations-cli', {
                cause: error,
            });
        }
        // A failing `ejt --json` still writes its error payload to stdout, and the exception carries
        // nothing but the exit code.
        if ('stdout' in error && typeof error.stdout === 'string' && error.stdout !== '') {
            return error.stdout;
        }
        throw error;
    }
}

function parse(stdout: string): Payload {
    let json: unknown;
    try {
        json = JSON.parse(stdout);
    } catch {
        throw new Error(`ejt returned something that is not JSON: ${stdout.slice(0, QUOTED_OUTPUT)}`);
    }
    const payload = payloadSchema.safeParse(json);
    if (!payload.success) {
        throw new Error(`ejt returned JSON that is not a payload: ${stdout.slice(0, QUOTED_OUTPUT)}`);
    }
    return payload.data;
}

const isEmpty = (namespaces: object): boolean => Object.keys(namespaces).length === 0;
const named = (draft: string | null): string => (draft === null ? 'master' : `the draft ${draft}`);
const isText = (part: unknown): part is string => typeof part === 'string' && part !== '';
