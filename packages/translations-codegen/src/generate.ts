import type { Catalog } from './catalog';
import { compileMessage } from './compile';
import { type Entry, localesOf, readNamespace } from './entries';
import { header } from './header';
import { type Import, imports } from './imports';
import { emitInterface } from './interface';
import { compare } from './order';
import { camelCase, pascalCase } from './spelling';
import { type FormatConfig, format } from 'oxfmt';

/** oxfmt's own defaults, for an app whose config leaves them out. */
const DEFAULT_PRINT_WIDTH = 100;
const DEFAULT_TAB_WIDTH = 2;
/** What an interface member's JSDoc line carries ahead of its text, after the indent. */
const DOC_PREFIX = ' * '.length;

export interface EmitOptions {
    /** The module the generated modules import the app's `Locale` type from. */
    readonly localeModule: string;
    /** The app's own oxfmt options, so the modules come out the way its `oxfmt --check` wants them. */
    readonly format: FormatConfig;
}

/**
 * Turns the whole-app catalog into the module set, keyed by file name. The draft is written into
 * every header rather than kept beside the modules, so it cannot be staged apart from the text it
 * describes. Pure: no repository access, no network, no credentials, and no reading of anything but
 * the catalog it is handed.
 */
export async function generate(
    catalog: Catalog,
    draft: string | null,
    options: EmitOptions,
): Promise<Map<string, string>> {
    const locales = localesOf(catalog);
    const docWidth =
        (options.format.printWidth ?? DEFAULT_PRINT_WIDTH) -
        (options.format.tabWidth ?? DEFAULT_TAB_WIDTH) -
        DOC_PREFIX;
    const files = new Map<string, string>();
    for (const namespace of Object.keys(catalog.namespaces).sort(compare)) {
        const entries = readNamespace(namespace, catalog.namespaces[namespace]?.keys ?? {}, locales);
        const used = new Set<Import>();
        const body = moduleBody(namespace, entries, locales, docWidth, used);
        const fileName = `${namespace}.${used.has('jsx') ? 'tsx' : 'ts'}`;
        const source = header(draft) + imports(used, options.localeModule) + '\n' + body;
        files.set(fileName, await formatted(fileName, source, options.format));
    }
    return files;
}

function moduleBody(
    namespace: string,
    entries: readonly Entry[],
    locales: readonly string[],
    docWidth: number,
    used: Set<Import>,
): string {
    const name = `${pascalCase(namespace)}Messages`;
    let source = emitInterface(namespace, name, entries, docWidth, used) + '\n';
    for (const locale of locales) {
        source += `const ${locale}: ${name} = {\n`;
        for (const entry of entries) {
            const compiled = compileMessage(namespace, entry, locale, used);
            source +=
                entry.placeholders.length === 0
                    ? `${entry.member}: ${compiled},\n`
                    : `${entry.member}: (args) => ${compiled},\n`;
        }
        source += '};\n\n';
    }
    // Annotated, so a locale the catalog gains is an excess property that fails to compile naming
    // itself. Losing one already fails at `BY_LOCALE[locale]`; gaining one satisfies a narrower
    // index in silence, and `Locale` is the app's own.
    source += `const BY_LOCALE: Record<Locale, ${name}> = { ${locales.join(', ')} };\n\n`;
    return (
        source + `export function ${camelCase(namespace)}(locale: Locale): ${name} {\nreturn BY_LOCALE[locale];\n}\n`
    );
}

async function formatted(fileName: string, source: string, config: FormatConfig): Promise<string> {
    const result = await format(fileName, source, config);
    if (result.errors.length > 0) {
        throw new Error(`${fileName}: the emitted module does not parse — ${result.errors[0]?.message ?? ''}`);
    }
    return result.code;
}
