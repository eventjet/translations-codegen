import type { Catalog, CatalogNamespace, Placeholder } from './catalog';
import { messageOf } from './errors';
import { byFirst, compare } from './order';
import { camelCase } from './spelling';
import { parse, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';

/** The interface JSDoc shows a member's English, so a reviewer can read the module without opening the catalog. */
const REFERENCE_LOCALE = 'en';

/** One catalog key, parsed and named, as the emitters read it. */
export interface Entry {
    readonly id: string;
    /** The catalog's own prose about the key, which says what the English alone cannot. */
    readonly description: string;
    readonly member: string;
    readonly placeholders: readonly (readonly [string, Placeholder])[];
    /** A key without placeholders is a plain value; one with them is a function of its arguments. */
    readonly takesArgs: boolean;
    /** A key returns a node exactly where the catalog declares a markup placeholder. */
    readonly returnsNode: boolean;
    readonly patterns: Readonly<Record<string, readonly MessageFormatElement[]>>;
    readonly english: string;
    /** How error messages name the key. */
    readonly where: string;
}

/** The union of every key's locales. The catalog declares no locale set, so a key missing one is an error. */
export function localesOf(catalog: Catalog): readonly string[] {
    const locales = new Set<string>();
    for (const { keys } of Object.values(catalog.namespaces)) {
        for (const key of Object.values(keys)) {
            for (const locale of Object.keys(key.translations)) {
                locales.add(locale);
            }
        }
    }
    return [...locales].toSorted(compare);
}

/** The namespace's keys in member-name order, which is the order an app's `sort-keys` rule reads. */
export function readNamespace(
    namespace: string,
    keys: CatalogNamespace['keys'],
    locales: readonly string[],
): readonly Entry[] {
    const byMember = new Map<string, Entry>();
    for (const [id, key] of Object.entries(keys)) {
        const member = camelCase(id);
        const clash = byMember.get(member);
        if (clash !== undefined) {
            const [first, second] = [clash.id, id].toSorted(compare);
            throw new Error(`${namespace}: keys ${first} and ${second} both name the member ${member}`);
        }
        const placeholders = Object.entries(key.placeholders ?? {}).toSorted(byFirst);
        const where = `${namespace}/${id}`;
        const patterns: Record<string, readonly MessageFormatElement[]> = {};
        for (const locale of locales) {
            const pattern = key.translations[locale];
            if (pattern === undefined) {
                throw new Error(`${where}: no ${locale} translation`);
            }
            patterns[locale] = parsePattern(pattern, `${where} (${locale})`);
        }
        const english = key.translations[REFERENCE_LOCALE];
        if (english === undefined) {
            throw new Error(`${where}: no ${REFERENCE_LOCALE} translation to document the member with`);
        }
        byMember.set(member, {
            description: key.description,
            english,
            id,
            member,
            patterns,
            placeholders,
            returnsNode: placeholders.some(([, placeholder]) => placeholder.type === 'markup'),
            takesArgs: placeholders.length > 0,
            where,
        });
    }
    return [...byMember.values()].toSorted((a, b) => compare(a.member, b.member));
}

function parsePattern(pattern: string, where: string): readonly MessageFormatElement[] {
    try {
        return parse(pattern, { requiresOtherClause: false });
    } catch (error) {
        throw new Error(`${where}: ${messageOf(error)}`, { cause: error });
    }
}
