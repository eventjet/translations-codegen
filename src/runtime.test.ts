import { formatNumber, plural, select } from './runtime';

describe('formatNumber', () => {
    it('groups thousands the way each locale does', () => {
        expect(formatNumber('de', 1234567.89)).toBe('1.234.567,89');
        expect(formatNumber('en', 1234567.89)).toBe('1,234,567.89');
    });

    it('leaves a four-digit integer ungrouped in Spanish, where German groups it', () => {
        expect(formatNumber('es', 1234)).toBe('1234');
        expect(formatNumber('de', 1234)).toBe('1.234');
    });
});

describe('plural', () => {
    const categories = { many: (): string => 'many', one: (): string => 'one', other: (): string => 'other' };

    it('picks the CLDR category the locale defines for the value', () => {
        expect(plural('en', 1, 0, categories)).toBe('one');
        expect(plural('en', 2, 0, categories)).toBe('other');
        expect(plural('de', 1, 0, categories)).toBe('one');
        expect(plural('de', 0, 0, categories)).toBe('other');
    });

    it('reaches Spanish `many`, which German and English never use', () => {
        expect(plural('es', 1000000, 0, categories)).toBe('many');
        expect(plural('de', 1000000, 0, categories)).toBe('other');
    });

    it('falls back to `other` for a category the message does not branch on', () => {
        expect(plural('es', 1000000, 0, { one: () => 'one', other: () => 'other' })).toBe('other');
    });

    it('matches an exact `=N` branch before any category', () => {
        expect(plural('en', 0, 0, { '=0': () => 'none', ...categories })).toBe('none');
        expect(plural('en', 1, 0, { '=1': () => 'exactly one', ...categories })).toBe('exactly one');
    });

    it('selects the category on the offset-adjusted value while `=N` still matches the raw one', () => {
        // "{n, plural, offset:1 =1 {…} one {…} other {…}}" with n = 2: the category is chosen for
        // 2 − 1 = 1, so `one` wins, and the `=1` branch does not, because it reads the raw 2.
        expect(plural('en', 2, 1, { '=1': () => 'exact', ...categories })).toBe('one');
        expect(plural('en', 1, 1, { '=1': () => 'exact', ...categories })).toBe('exact');
    });
});

describe('select', () => {
    const branches = { free: (): string => 'free', other: (): string => 'other', paid: (): string => 'paid' };

    it('picks the branch named by the value', () => {
        expect(select('free', branches)).toBe('free');
        expect(select('paid', branches)).toBe('paid');
    });

    it('falls through to `other` for a value no branch names', () => {
        expect(select('donation', branches)).toBe('other');
    });

    it('is not fooled by a value that names something on Object.prototype', () => {
        expect(select('toString', branches)).toBe('other');
    });
});
