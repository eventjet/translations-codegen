import { toCatalog } from './ejt';

const NAMESPACES = {
    'home-page': { keys: { greeting: { description: 'Greets the visitor', translations: { en: 'Hello' } } } },
};

const stdout = (payload: unknown): string => JSON.stringify(payload);
const QUOTED_OUTPUT = 200;

describe('toCatalog', () => {
    it('narrows the payload to the namespaces the emitter reads', () => {
        expect(toCatalog('web', stdout({ namespaces: NAMESPACES, ok: true }), null)).toEqual({
            namespaces: NAMESPACES,
        });
    });

    it('keeps a draft read whose draft is the one that was asked for', () => {
        expect(toCatalog('web', stdout({ draft: 'my-draft', namespaces: NAMESPACES, ok: true }), 'my-draft')).toEqual({
            namespaces: NAMESPACES,
        });
    });

    it('throws what ejt says when the payload is not ok', () => {
        expect(() =>
            toCatalog(
                'web',
                stdout({ details: { hint: 'run ejt login' }, message: 'not authenticated', ok: false }),
                null,
            ),
        ).toThrow('ejt: not authenticated — run ejt login');
    });

    it('throws on a payload with no ok at all, which is not a payload ejt writes', () => {
        expect(() => toCatalog('web', stdout({ namespaces: NAMESPACES }), null)).toThrow(
            'ejt returned JSON that is not a payload',
        );
    });

    it('throws what ejt says on a failure with no hint', () => {
        expect(() => toCatalog('web', stdout({ message: 'no such app', ok: false }), null)).toThrow('ejt: no such app');
    });

    it('refuses a draft when master was asked for', () => {
        expect(() => toCatalog('web', stdout({ draft: 'my-draft', namespaces: NAMESPACES, ok: true }), null)).toThrow(
            'ejt read the draft my-draft, but master was asked for',
        );
    });

    it('refuses master when a draft was asked for', () => {
        expect(() => toCatalog('web', stdout({ namespaces: NAMESPACES, ok: true }), 'my-draft')).toThrow(
            'ejt read master, but the draft my-draft was asked for',
        );
    });

    it('refuses the draft it was not asked for', () => {
        expect(() =>
            toCatalog('web', stdout({ draft: 'other', namespaces: NAMESPACES, ok: true }), 'my-draft'),
        ).toThrow('ejt read the draft other, but the draft my-draft was asked for');
    });

    // Baking this would prune every module, so it has to fail before the bake, not report `Baked 0`.
    it('refuses a catalog with no namespaces', () => {
        expect(() => toCatalog('web', stdout({ namespaces: {}, ok: true }), null)).toThrow(
            'ejt returned a catalog with no namespaces for the app web',
        );
    });

    it('refuses a payload whose namespaces are missing', () => {
        expect(() => toCatalog('web', stdout({ ok: true }), null)).toThrow(
            'ejt returned a catalog with no namespaces for the app web',
        );
    });

    it('refuses a payload whose namespaces are not a map', () => {
        expect(() => toCatalog('web', stdout({ namespaces: null, ok: true }), null)).toThrow(
            'ejt returned a catalog with no namespaces for the app web',
        );
    });

    it('refuses a key the emitter cannot read, rather than baking a broken module', () => {
        expect(() =>
            toCatalog(
                'web',
                stdout({
                    namespaces: { ui: { keys: { close: { description: 'Button label', translations: 'Close' } } } },
                    ok: true,
                }),
                null,
            ),
        ).toThrow('ejt returned a catalog this bake cannot read');
    });

    // The emitter reads none of these — `languages`, and a description per placeholder — but a read that
    // dropped them would change what callers downstream get.
    it('keeps the fields the emitter does not read', () => {
        const namespaces = {
            ui: {
                keys: {
                    close: {
                        description: 'Button label',
                        placeholders: {
                            count: { description: 'How many are left', type: 'number' },
                            kind: { cases: ['seat', 'table'], description: 'What is being closed', type: 'select' },
                        },
                        translations: { en: 'Close' },
                    },
                },
            },
        };
        expect(toCatalog('web', stdout({ languages: ['en'], namespaces, ok: true }), null)).toEqual({ namespaces });
    });

    it('names the placeholder type it does not know, rather than failing anonymously', () => {
        const namespaces = {
            ui: {
                keys: {
                    close: {
                        description: 'Button label',
                        placeholders: { at: { type: 'currency' } },
                        translations: {},
                    },
                },
            },
        };
        expect(() => toCatalog('web', stdout({ namespaces, ok: true }), null)).toThrow(
            'ui.keys.close.placeholders.at.type',
        );
    });

    it('quotes what it got when stdout is not JSON', () => {
        expect(() => toCatalog('web', 'ejt: command not found', null)).toThrow(
            'ejt returned something that is not JSON: ejt: command not found',
        );
    });

    it('truncates a long non-JSON stdout, so a failure stays readable', () => {
        const quoted = 'x'.repeat(QUOTED_OUTPUT);
        expect(() => toCatalog('web', `${quoted}${quoted}`, null)).toThrow(
            `ejt returned something that is not JSON: ${quoted}`,
        );
    });
});
