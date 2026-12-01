import { z } from 'zod';

/**
 * The whole-app catalog `ejt get catalog` returns, narrowed to the fields the emitter reads. Every
 * object is loose, because the payload carries more than the emitter reads — `languages` and
 * `baseBranch` at the top, a description per placeholder — and dropping those would change what a
 * read returns. The schemas are the only statement of the shape: the types below are read off them,
 * so the two cannot disagree.
 */
const placeholderSchema = z.discriminatedUnion('type', [
    z.looseObject({ type: z.enum(['text', 'number', 'integer', 'markup', 'dateTime']) }),
    z.looseObject({
        cases: z.array(z.string()).readonly(),
        /**
         * False means the runtime can emit a value outside `cases`, so the TypeScript type stays open.
         * The catalog schema makes it optional, and an absent declaration is read as the open case.
         */
        exhaustive: z.boolean().optional(),
        type: z.literal('select'),
    }),
]);

const keySchema = z.looseObject({
    /** Why the key exists and where it renders. The catalog requires one of every key. */
    description: z.string(),
    placeholders: z.record(z.string(), placeholderSchema).optional(),
    /** The ICU pattern per locale. The locale set is the union across the catalog; nothing declares it. */
    translations: z.record(z.string(), z.string()),
});

const namespaceSchema = z.looseObject({
    /** Key id to entry, as the namespace's `messages.json` is keyed. */
    keys: z.record(z.string(), keySchema),
});

/**
 * An app's data directory always holds at least one namespace — upstream validation refuses an app
 * without one — so an empty map is a read that went wrong, and baking it would prune every module.
 */
export const namespacesSchema = z
    .record(z.string(), namespaceSchema)
    .refine((namespaces) => Object.keys(namespaces).length > 0, { error: 'the catalog has no namespaces' });

export interface Catalog {
    readonly namespaces: z.infer<typeof namespacesSchema>;
}

export type CatalogNamespace = z.infer<typeof namespaceSchema>;
export type CatalogKey = z.infer<typeof keySchema>;
export type Placeholder = z.infer<typeof placeholderSchema>;
