/**
 * The whole-app catalog `ejt get catalog` returns, narrowed to the fields the emitter reads. The
 * payload carries more — `languages`, and a description per placeholder — and stays assignable
 * because nothing here forbids it.
 */
export interface Catalog {
    readonly namespaces: Readonly<Record<string, CatalogNamespace>>;
}

export interface CatalogNamespace {
    /** Key id to entry, as the namespace's `messages.json` is keyed. */
    readonly keys: Readonly<Record<string, CatalogKey>>;
}

export interface CatalogKey {
    /** Why the key exists and where it renders. The catalog requires one of every key, so it is not optional here. */
    readonly description: string;
    readonly placeholders?: Readonly<Record<string, Placeholder>>;
    /** The ICU pattern per locale. The locale set is the union across the catalog; nothing declares it. */
    readonly translations: Readonly<Record<string, string>>;
}

export type Placeholder = SimplePlaceholder | SelectPlaceholder;

interface SimplePlaceholder {
    readonly type: 'text' | 'number' | 'integer' | 'markup' | 'dateTime';
}

interface SelectPlaceholder {
    readonly type: 'select';
    readonly cases: readonly string[];
    /**
     * False means the runtime can emit a value outside `cases`, so the TypeScript type stays open.
     * The catalog schema makes it optional, and an absent declaration is read as the open case.
     */
    readonly exhaustive?: boolean;
}
