import type { EmitOptions } from './generate';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FormatConfig } from 'oxfmt';
import ts from '@typescript/typescript6';
import { z } from 'zod';

export const CONFIG_FILE = 'translations-codegen.config.json';
/** oxfmt's own config files, in the order it looks for them. */
const FORMAT_FILES = ['.oxfmtrc.json', '.oxfmtrc.jsonc'];
/** The parts of an oxfmt config that pick files rather than say how one file is printed. */
const FILE_SELECTION = new Set(['$schema', 'ignorePatterns', 'overrides']);

const configSchema = z.strictObject({
    /** The app in the catalog, as `ejt get catalog --app` names it. */
    app: z.string().min(1),
    /** The module specifier the generated modules import the app's `Locale` type from. */
    localeModule: z.string().min(1),
    /** Where the generated modules go, relative to the project. The generator owns every file in it. */
    outDir: z.string().min(1),
    /** The project the dead-keys report walks and a refresh type-checks, relative to the project. */
    tsconfig: z.string().min(1).default('tsconfig.json'),
});

/** An app's setup, resolved against the directory the command runs in. */
export interface Project {
    readonly app: string;
    readonly root: string;
    readonly directory: string;
    readonly tsconfig: string;
    readonly emit: EmitOptions;
}

export function loadProject(root: string): Project {
    const path = join(root, CONFIG_FILE);
    if (!existsSync(path)) {
        throw new Error(`${CONFIG_FILE} is missing from ${root}`);
    }
    const config = configSchema.safeParse(readJson(path));
    if (!config.success) {
        throw new Error(`${CONFIG_FILE} is not valid: ${z.prettifyError(config.error)}`);
    }
    const { app, localeModule, outDir, tsconfig } = config.data;
    return {
        app,
        directory: resolve(root, outDir),
        emit: { format: formatConfig(root), localeModule },
        root,
        tsconfig: resolve(root, tsconfig),
    };
}

/**
 * The app's own oxfmt options, read from the config file `oxfmt` itself would read, so the
 * generated modules pass the app's `oxfmt --check` without a second copy of its settings. Only the
 * top level applies: oxfmt's API takes print options, not the rules that pick a file.
 */
function formatConfig(root: string): FormatConfig {
    const path = FORMAT_FILES.map((name) => join(root, name)).find((candidate) => existsSync(candidate));
    if (path === undefined) {
        return {};
    }
    const config = z.record(z.string(), z.unknown()).safeParse(readJson(path));
    if (!config.success) {
        throw new Error(`${path} does not hold an object`);
    }
    return Object.fromEntries(Object.entries(config.data).filter(([option]) => !FILE_SELECTION.has(option)));
}

/** JSON with comments and trailing commas allowed, as both `.oxfmtrc.jsonc` and a tsconfig allow them. */
function readJson(path: string): unknown {
    const parsed = ts.parseConfigFileTextToJson(path, readFileSync(path, 'utf8'));
    if (parsed.error !== undefined) {
        throw new Error(`${path}: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, ' ')}`);
    }
    const config: unknown = parsed.config;
    return config;
}
