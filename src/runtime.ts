const numberFormats = new Map<string, Intl.NumberFormat>();

/** A number as the locale writes it, with its grouping and decimal separators. */
export function formatNumber(locale: string, value: number): string {
    let format = numberFormats.get(locale);
    if (format === undefined) {
        format = new Intl.NumberFormat(locale);
        numberFormats.set(locale, format);
    }
    return format.format(value);
}

/** Every branch set the emitter produces has an `other`; the rest are CLDR categories and exact `=N` matches. */
export type Branches<T> = { other: () => T } & Record<string, (() => T) | undefined>;

const pluralRules = new Map<string, Intl.PluralRules>();

/** A branch name is runtime data, so it can name an `Object.prototype` member. Own properties only. */
const branch = <T>(branches: Branches<T>, name: string): (() => T) | undefined =>
    Object.hasOwn(branches, name) ? branches[name] : undefined;

/**
 * The branch of an ICU `plural` that `value` selects in `locale`.
 *
 * Exact `=N` branches win on the raw value; CLDR categories are selected on the offset-adjusted
 * value. That asymmetry is ICU's, and a message using `offset:` depends on it.
 */
export function plural<T>(locale: string, value: number, offset: number, branches: Branches<T>): T {
    const exact = branch(branches, `=${value}`);
    if (exact !== undefined) {
        return exact();
    }
    let rules = pluralRules.get(locale);
    if (rules === undefined) {
        rules = new Intl.PluralRules(locale);
        pluralRules.set(locale, rules);
    }
    return (branch(branches, rules.select(value - offset)) ?? branches.other)();
}

/** The branch of an ICU `select` that `value` names, or `other`. */
export function select<T>(value: string, branches: Branches<T>): T {
    return (branch(branches, value) ?? branches.other)();
}
