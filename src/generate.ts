import type { Catalog } from './catalog';
import { compileMessage } from './compile';
import { type Entry, localesOf, readNamespace } from './entries';
import { header } from './header';
import { type Helper, imports } from './imports';
import { emitInterface } from './interface';
import { compare } from './order';
import { camelCase, pascalCase } from './spelling';
import { type FormatConfig, format } from 'oxfmt';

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
    const sources = Object.keys(catalog.namespaces)
        .toSorted(compare)
        .map((namespace): readonly [string, string] => {
            const entries = readNamespace(namespace, catalog.namespaces[namespace]?.keys ?? {}, locales);
            const { body, helpers } = moduleBody(namespace, entries, locales, options.format);
            // From the contract, not from whether some message's text happens to need a fragment, so a
            // reword never renames the module. A `.tsx` module without JSX is still valid.
            const returnsNode = entries.some((entry) => entry.returnsNode);
            const fileName = `${namespace}.${returnsNode ? 'tsx' : 'ts'}`;
            return [fileName, header(draft) + imports(helpers, returnsNode, options.localeModule) + '\n' + body];
        });
    return new Map(
        await Promise.all(
            sources.map(async ([fileName, source]): Promise<readonly [string, string]> => [
                fileName,
                await formatted(fileName, source, options.format),
            ]),
        ),
    );
}

function moduleBody(
    namespace: string,
    entries: readonly Entry[],
    locales: readonly string[],
    config: FormatConfig,
): { readonly body: string; readonly helpers: ReadonlySet<Helper> } {
    const used = new Set<Helper>();
    const name = `${pascalCase(namespace)}Messages`;
    let source = emitInterface(namespace, name, entries, config) + '\n';
    for (const locale of locales) {
        source += `const ${locale}: ${name} = {\n`;
        for (const entry of entries) {
            const { expression: compiled, helpers } = compileMessage(namespace, entry, locale);
            for (const helper of helpers) {
                used.add(helper);
            }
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
    source += `export function ${camelCase(namespace)}(locale: Locale): ${name} {\nreturn BY_LOCALE[locale];\n}\n`;
    return { body: source, helpers: used };
}

async function formatted(fileName: string, source: string, config: FormatConfig): Promise<string> {
    const result = await format(fileName, source, config);
    if (result.errors.length > 0) {
        throw new Error(`${fileName}: the emitted module does not parse — ${result.errors[0]?.message ?? ''}`);
    }
    return result.code;
}
