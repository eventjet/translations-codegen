import type { Catalog, CatalogKey, CatalogNamespace } from './catalog';
import type { EmitOptions } from './generate';

/** What a fixture writes where the payload would carry a description, so only tests about one name it. */
const DESCRIPTION = 'What the key is for.';

/** A key as a test writes one. The catalog requires a description; a test that says nothing gets the stand-in. */
type FixtureKey = Pick<CatalogKey, 'placeholders' | 'translations'> & { readonly description?: string };

/** A catalog as a test writes one: namespace to keys, with the wrapper the payload puts around them. */
export type Fixture = Readonly<Record<string, Readonly<Record<string, FixtureKey>>>>;

export const catalog = (namespaces: Fixture): Catalog => ({
    namespaces: Object.fromEntries(
        Object.entries(namespaces).map(([namespace, keys]) => [namespace, { keys: described(keys) }]),
    ),
});

const described = (keys: Readonly<Record<string, FixtureKey>>): CatalogNamespace['keys'] =>
    Object.fromEntries(
        Object.entries(keys).map(([id, key]) => [id, { ...key, description: key.description ?? DESCRIPTION }]),
    );

/**
 * How the tests emit: four-space indents and a 120-column line, and the `Locale` of a test project,
 * whose modules sit in `src/generated/` beside its `src/locale.ts`.
 */
export const EMIT: EmitOptions = {
    format: { printWidth: 120, quoteProps: 'consistent', singleQuote: true, tabWidth: 4 },
    localeModule: '../locale',
};
