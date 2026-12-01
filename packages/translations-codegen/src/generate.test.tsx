import { catalog, EMIT, type Fixture } from './catalog-fixture';
import { loadProject } from './config';
import { generate } from './generate';
import * as runtime from './runtime';
import { createTestProject } from './test-project';
import { typeErrors } from './typecheck';
import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsxRuntime from 'react/jsx-runtime';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

/** The locales of a test project's `Locale`. */
type Locale = 'de' | 'en';

/** Every locale, so a fixture module's `BY_LOCALE` covers the test project's `Locale`. */
const inEveryLocale = (pattern: string): Record<Locale, string> => ({ de: pattern, en: pattern });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const OXFMT = resolve(import.meta.dirname, '..', 'node_modules', '.bin', 'oxfmt');

const emit = async (namespaces: Fixture, options = EMIT): Promise<string> => {
    const files = await generate(catalog(namespaces), null, options);
    const [source] = [...files.values()];
    if (source === undefined) {
        throw new Error('nothing emitted');
    }
    return source;
};

type MessageArgs = Readonly<Record<string, unknown>>;

/**
 * The emitted namespace of a fixture, reached through the two things a test wants from it. The
 * module is transpiled and executed here, so its exports arrive untyped: the factory, the record it
 * returns and every message read out of it are checked as the test reaches for them. What the
 * emitted *types* claim is not asserted here — `type-checks in an app` proves that.
 */
interface EmittedNamespace {
    /** The message at `key`, rendered for `locale`. */
    text: (locale: Locale, key: string, args?: MessageArgs) => string;
    /** The same, where a markup placeholder makes the message a node, rendered to markup. */
    node: (locale: Locale, key: string, args: MessageArgs) => string;
}

const isFactory = (value: unknown): value is (locale: Locale) => unknown => typeof value === 'function';
const isMessage = (value: unknown): value is (args: MessageArgs) => unknown => typeof value === 'function';

const namespaceOf = (exports: Record<string, unknown>): EmittedNamespace => {
    const factory = exports.ns;
    if (!isFactory(factory)) {
        throw new Error('the emitted module did not export a namespace factory');
    }
    const read = (locale: Locale, key: string, args: MessageArgs): unknown => {
        const messages = factory(locale);
        if (!isRecord(messages)) {
            throw new Error(`the namespace factory returned ${typeof messages} for ${locale}`);
        }
        const message = messages[key];
        if (typeof message === 'string') {
            return message;
        }
        if (!isMessage(message)) {
            throw new Error(`the emitted module has no message named ${key}`);
        }
        return message(args);
    };
    return {
        node: (locale, key, args) => {
            const rendered = read(locale, key, args);
            if (!isValidElement(rendered)) {
                throw new Error(`${key} rendered ${typeof rendered}, not a node`);
            }
            return renderToStaticMarkup(rendered);
        },
        text: (locale, key, args = {}) => {
            const rendered = read(locale, key, args);
            if (typeof rendered !== 'string') {
                throw new Error(`${key} rendered ${typeof rendered}, not a string`);
            }
            return rendered;
        },
    };
};

/**
 * Runs an emitted module, so a test can assert on what a message renders rather than on the source
 * that produces it. The runtime is the real one; nothing else is substituted.
 */
async function evaluate(namespaces: Fixture): Promise<EmittedNamespace> {
    const [[fileName, source] = ['', '']] = [...(await generate(catalog(namespaces), null, EMIT))];
    const javascript = ts.transpileModule(source, {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        fileName,
    }).outputText;
    const loaded: { exports: Record<string, unknown> } = { exports: {} };
    const sandbox = {
        exports: loaded.exports,
        module: loaded,
        require: (specifier: string): unknown => {
            const available: Record<string, unknown> = {
                '@eventjet/translations-codegen': runtime,
                'react/jsx-runtime': jsxRuntime,
            };
            const found = available[specifier];
            if (found === undefined) {
                throw new Error(`the emitted module imports ${specifier}, which nothing here provides`);
            }
            return found;
        },
    };
    vm.runInNewContext(javascript, sandbox, { filename: fileName });
    return namespaceOf(loaded.exports);
}

describe('generate', () => {
    it('emits a namespace of plain strings as one module per namespace', async () => {
        const files = await generate(
            catalog({
                ui: {
                    close: {
                        description: 'Accessible name of the icon-only button that dismisses a modal dialog.',
                        translations: { de: 'Schließen', en: 'Close' },
                    },
                },
            }),
            null,
            EMIT,
        );

        expect([...files.keys()]).toEqual(['ui.ts']);
        expect(files.get('ui.ts')).toBe(`/**
 * @generated by \`translations-codegen\` — do not edit manually.
 */
import type { Locale } from '../locale';

interface UiMessages {
    /**
     * "Close"
     *
     * Accessible name of the icon-only button that dismisses a modal dialog.
     *
     * @key close
     */
    readonly close: string;
}

const de: UiMessages = {
    close: 'Schließen',
};

const en: UiMessages = {
    close: 'Close',
};

const BY_LOCALE: Record<Locale, UiMessages> = { de, en };

export function ui(locale: Locale): UiMessages {
    return BY_LOCALE[locale];
}
`);
    });

    it('emits a module with markup, plurals and placeholders, in full', async () => {
        // The members come out in member-name order, which is the order an app's `sort-keys` reads.
        const files = await generate(
            catalog({
                'library-page': {
                    'books.summary': {
                        description:
                            'Collapsed summary of the reading list: how many books are on it and how many pages they come to together. A fragment, not a sentence.',
                        placeholders: { numberOfBooks: { type: 'integer' }, pages: { type: 'text' } },
                        translations: {
                            de: '{numberOfBooks, plural, one {# Buch, {pages} Seiten} other {# Bücher, {pages} Seiten}}',
                            en: '{numberOfBooks, plural, one {# book, {pages} pages} other {# books, {pages} pages}}',
                        },
                    },
                    'borrow-button-label': {
                        description: 'Button at the foot of a book page that adds the book to the reading list.',
                        translations: {
                            de: 'Ausleihen',
                            en: 'Borrow',
                        },
                    },
                    'loan-expired': {
                        description:
                            'Warning banner that replaces the reading list once the loan period has run out; nothing can be renewed any more and the reader has to borrow the books again.',
                        placeholders: { HomeLink: { type: 'markup' } },
                        translations: {
                            de: 'Leider ist Ihre Leihfrist abgelaufen. Bitte gehen Sie zur <HomeLink>Startseite</HomeLink> zurück und leihen Sie die Bücher erneut aus!',
                            en: 'Your loan has expired. Please go back to the <HomeLink>homepage</HomeLink> and borrow the books again!',
                        },
                    },
                },
            }),
            null,
            EMIT,
        );

        expect(files.get('library-page.tsx')).toBe(`/**
 * @generated by \`translations-codegen\` — do not edit manually.
 */
import type { ReactNode } from 'react';
import { formatNumber, plural } from '@eventjet/translations-codegen';
import type { Locale } from '../locale';

interface LibraryPageMessages {
    /**
     * "{numberOfBooks, plural, one {# book, {pages} pages} other {# books, {pages} pages}}"
     *
     * Collapsed summary of the reading list: how many books are on it and how many pages they come to together. A
     * fragment, not a sentence.
     *
     * @key books.summary
     */
    readonly booksSummary: (args: { numberOfBooks: number; pages: string }) => string;
    /**
     * "Borrow"
     *
     * Button at the foot of a book page that adds the book to the reading list.
     *
     * @key borrow-button-label
     */
    readonly borrowButtonLabel: string;
    /**
     * "Your loan has expired. Please go back to the <HomeLink>homepage</HomeLink> and borrow the books again!"
     *
     * Warning banner that replaces the reading list once the loan period has run out; nothing can be renewed any more
     * and the reader has to borrow the books again.
     *
     * @key loan-expired
     */
    readonly loanExpired: (args: { HomeLink: (children: ReactNode) => ReactNode }) => ReactNode;
}

const de: LibraryPageMessages = {
    booksSummary: (args) =>
        plural('de', args.numberOfBooks, 0, {
            one: () => \`\${formatNumber('de', args.numberOfBooks)} Buch, \${args.pages} Seiten\`,
            other: () => \`\${formatNumber('de', args.numberOfBooks)} Bücher, \${args.pages} Seiten\`,
        }),
    borrowButtonLabel: 'Ausleihen',
    loanExpired: (args) => (
        <>
            Leider ist Ihre Leihfrist abgelaufen. Bitte gehen Sie zur {args.HomeLink('Startseite')} zurück und leihen
            Sie die Bücher erneut aus!
        </>
    ),
};

const en: LibraryPageMessages = {
    booksSummary: (args) =>
        plural('en', args.numberOfBooks, 0, {
            one: () => \`\${formatNumber('en', args.numberOfBooks)} book, \${args.pages} pages\`,
            other: () => \`\${formatNumber('en', args.numberOfBooks)} books, \${args.pages} pages\`,
        }),
    borrowButtonLabel: 'Borrow',
    loanExpired: (args) => (
        <>Your loan has expired. Please go back to the {args.HomeLink('homepage')} and borrow the books again!</>
    ),
};

const BY_LOCALE: Record<Locale, LibraryPageMessages> = { de, en };

export function libraryPage(locale: Locale): LibraryPageMessages {
    return BY_LOCALE[locale];
}
`);
    });

    it('reads the payload `ejt get catalog` prints, envelope and descriptions and all', async () => {
        // A namespace carries its keys under `keys`, and both a key and a placeholder carry a
        // description — the key's documents the member, the placeholder's nothing. Nothing is cast
        // to `Catalog`; the payload is assignable as it stands.
        const payload = {
            action: 'get-catalog',
            app: 'web',
            baseBranch: 'master',
            languages: ['de', 'en'],
            namespaces: {
                'library-page': {
                    keys: {
                        'loan-expired': {
                            description: 'Warning banner shown once the loan period has run out',
                            placeholders: {
                                HomeLink: {
                                    description: 'Wraps the link back to the home page.',
                                    type: 'markup',
                                },
                            },
                            translations: {
                                de: 'Bitte gehen Sie zur <HomeLink>Startseite</HomeLink> zurück.',
                                en: 'Please go back to the <HomeLink>homepage</HomeLink>.',
                            },
                        },
                    },
                },
            },
            ok: true,
        } as const;

        const files = await generate(payload, null, EMIT);

        expect([...files.keys()]).toEqual(['library-page.tsx']);
        expect(files.get('library-page.tsx')).toContain(
            'readonly loanExpired: (args: { HomeLink: (children: ReactNode) => ReactNode }) => ReactNode;',
        );
        expect(files.get('library-page.tsx')).toContain(' * Warning banner shown once the loan period has run out\n');
        expect(files.get('library-page.tsx')).not.toContain('Wraps the link back to the home page.');
    });

    describe('the argument and return types', () => {
        it('reads every argument type off the catalog, never off the pattern', async () => {
            const source = await emit({
                ns: {
                    key: {
                        placeholders: {
                            amount: { type: 'number' },
                            count: { type: 'integer' },
                            name: { type: 'text' },
                        },
                        // The pattern branches on `count`, which would infer as a number either way,
                        // and interpolates the other two, which would infer as strings.
                        translations: inEveryLocale('{name} {amount} {count, plural, other {#}}'),
                    },
                },
            });

            expect(source).toContain(
                'readonly key: (args: { amount: number; count: number; name: string }) => string;',
            );
        });

        it('leaves a select open unless the catalog calls its cases exhaustive', async () => {
            const cases = ['free', 'paid'];
            const translations = inEveryLocale('{kind, select, free {free} other {paid}}');

            const open = await emit({
                ns: { key: { placeholders: { kind: { cases, exhaustive: false, type: 'select' } }, translations } },
            });
            const closed = await emit({
                ns: { key: { placeholders: { kind: { cases, exhaustive: true, type: 'select' } }, translations } },
            });

            expect(open).toContain(`readonly key: (args: { kind: 'free' | 'paid' | (string & {}) }) => string;`);
            expect(closed).toContain(`readonly key: (args: { kind: 'free' | 'paid' }) => string;`);
        });

        it('indexes a placeholder whose ICU name is not a TypeScript identifier', async () => {
            // ICU allows a name TypeScript cannot spell after a dot, and a translator can write one.
            const namespaces: Fixture = {
                ns: {
                    key: {
                        placeholders: { '2ndPlace': { type: 'integer' } },
                        translations: inEveryLocale('{2ndPlace, plural, other {# behind}}'),
                    },
                },
            };
            const ns = await evaluate(namespaces);

            expect(await emit(namespaces)).toContain(`readonly key: (args: { '2ndPlace': number }) => string;`);
            expect(ns.text('de', 'key', { '2ndPlace': 1234 })).toBe('1.234 behind');
        });

        it('returns a node where a markup placeholder is declared and a string everywhere else', async () => {
            const source = await emit({
                ns: {
                    plain: { placeholders: { name: { type: 'text' } }, translations: inEveryLocale('Hello {name}') },
                    rich: {
                        placeholders: { link: { type: 'markup' } },
                        translations: inEveryLocale('Read the <link>terms</link>.'),
                    },
                },
            });

            expect(source).toContain(
                'readonly rich: (args: { link: (children: ReactNode) => ReactNode }) => ReactNode;',
            );
            expect(source).toContain('readonly plain: (args: { name: string }) => string;');
        });
    });

    describe('what a message renders', () => {
        it('interpolates a text placeholder into the locale it was asked for', async () => {
            const ns = await evaluate({
                ns: {
                    greeting: {
                        placeholders: { name: { type: 'text' } },
                        translations: { de: 'Hallo {name}!', en: 'Hello {name}!' },
                    },
                },
            });
            expect(ns.text('de', 'greeting', { name: 'Ada' })).toBe('Hallo Ada!');
            expect(ns.text('en', 'greeting', { name: 'Ada' })).toBe('Hello Ada!');
        });

        it('formats a placeholder the catalog declares numeric, which the ICU runtime left bare', async () => {
            const ns = await evaluate({
                ns: {
                    seats: {
                        placeholders: { available: { type: 'integer' } },
                        translations: inEveryLocale('{available} seats'),
                    },
                },
            });
            expect(ns.text('de', 'seats', { available: 1234 })).toBe('1.234 seats');
            expect(ns.text('en', 'seats', { available: 1234 })).toBe('1,234 seats');
        });

        it('picks the plural branch of the locale it was asked for, with # formatted', async () => {
            const ns = await evaluate({
                ns: {
                    books: {
                        placeholders: { count: { type: 'integer' } },
                        translations: {
                            de: '{count, plural, one {# Buch} other {# Bücher}}',
                            en: '{count, plural, one {# book} other {# books}}',
                        },
                    },
                },
            });
            expect(ns.text('de', 'books', { count: 1 })).toBe('1 Buch');
            expect(ns.text('de', 'books', { count: 1234 })).toBe('1.234 Bücher');
            expect(ns.text('en', 'books', { count: 2 })).toBe('2 books');
        });

        it('matches an exact =N branch on the raw value and a category on the offset-adjusted one', async () => {
            const ns = await evaluate({
                ns: {
                    others: {
                        placeholders: { count: { type: 'integer' } },
                        translations: inEveryLocale(
                            '{count, plural, offset:1 =0 {nobody} one {and one other} other {and # others}}',
                        ),
                    },
                },
            });
            expect(ns.text('en', 'others', { count: 0 })).toBe('nobody');
            expect(ns.text('en', 'others', { count: 2 })).toBe('and one other');
            expect(ns.text('en', 'others', { count: 4 })).toBe('and 3 others');
        });

        it('falls a select through to its other branch', async () => {
            const ns = await evaluate({
                ns: {
                    price: {
                        placeholders: { kind: { cases: ['free'], exhaustive: false, type: 'select' } },
                        translations: inEveryLocale('{kind, select, free {Free} other {Paid}}'),
                    },
                },
            });
            expect(ns.text('en', 'price', { kind: 'free' })).toBe('Free');
            expect(ns.text('en', 'price', { kind: 'donation' })).toBe('Paid');
        });

        it('renders markup through the handler the call site passes, keeping the spaces around it', async () => {
            const ns = await evaluate({
                ns: {
                    expired: {
                        placeholders: { HomeLink: { type: 'markup' } },
                        translations: inEveryLocale(
                            'Your loan has expired. Please go back to the <HomeLink>homepage</HomeLink> and borrow the books again!',
                        ),
                    },
                },
            });

            expect(
                ns.node('en', 'expired', {
                    HomeLink: (children: ReactNode) => <a href="https://example.com/">{children}</a>,
                }),
            ).toBe(
                'Your loan has expired. Please go back to the <a href="https://example.com/">homepage</a> and borrow the books again!',
            );
        });

        it('renders text the same whether or not the key declares markup', async () => {
            // JSX decodes entities and eats newlines; a plain string does neither. One catalog text
            // must not render two ways depending on a declaration a translator cannot see.
            const text = 'Books & magazines, incl. VAT';
            const ns = await evaluate({
                ns: {
                    plain: { translations: inEveryLocale(text) },
                    rich: {
                        placeholders: { b: { type: 'markup' } },
                        translations: inEveryLocale(`${text}: <b>all</b>`),
                    },
                },
            });

            expect(ns.text('en', 'plain')).toBe(text);
            expect(ns.node('en', 'rich', { b: (children: ReactNode) => <em>{children}</em> })).toBe(
                'Books &amp; magazines, incl. VAT: <em>all</em>',
            );
        });

        it('keeps a character reference as text rather than decoding it', async () => {
            const ns = await evaluate({
                ns: {
                    rich: {
                        placeholders: { b: { type: 'markup' } },
                        translations: inEveryLocale('Fish &amp; chips: <b>today</b>'),
                    },
                },
            });

            expect(ns.node('en', 'rich', { b: (children: ReactNode) => <em>{children}</em> })).toBe(
                'Fish &amp;amp; chips: <em>today</em>',
            );
        });
    });

    describe('the module', () => {
        it('names members in flat camelCase and emits them in member-name order', async () => {
            const source = await emit({
                ns: {
                    'reader-data-section-title': { translations: inEveryLocale('Reader details') },
                    'reader-data.edit-button-label': { translations: inEveryLocale('Edit') },
                    'reader-data.show-details-button-label': { translations: inEveryLocale('Show details') },
                },
            });

            expect(source.match(/^ {4}readonly \w+/gm)).toEqual([
                '    readonly readerDataEditButtonLabel',
                '    readonly readerDataSectionTitle',
                '    readonly readerDataShowDetailsButtonLabel',
            ]);
        });

        it('imports only the runtime helpers it calls', async () => {
            const plain = await emit({ ns: { key: { translations: inEveryLocale('No arguments here') } } });
            const pluralOnly = await emit({
                ns: {
                    key: {
                        placeholders: { count: { type: 'integer' } },
                        translations: inEveryLocale('{count, plural, one {one} other {many}}'),
                    },
                },
            });
            // The message names the helpers as text; nothing in the module calls them.
            const decoy = await emit({ ns: { key: { translations: inEveryLocale('plural( select( formatNumber(') } } });

            expect(plain).toContain(`\n */\nimport type { Locale } from '../locale';\n\ninterface`);
            expect(decoy).toContain(`\n */\nimport type { Locale } from '../locale';\n\ninterface`);
            expect(pluralOnly).toContain(
                `import { plural } from '@eventjet/translations-codegen';\nimport type { Locale } from '../locale';\n`,
            );
        });

        it('imports the app its own Locale from the module the app names', async () => {
            const source = await emit(
                { ns: { key: { translations: inEveryLocale('Hello') } } },
                { ...EMIT, localeModule: '#/src/i18n/locale.ts' },
            );

            expect(source).toContain(`import type { Locale } from '#/src/i18n/locale.ts';`);
        });

        it('is .tsx only for the namespace that declares a markup placeholder', async () => {
            const files = await generate(
                catalog({
                    plain: { key: { translations: inEveryLocale('Plain') } },
                    rich: {
                        key: {
                            placeholders: { b: { type: 'markup' } },
                            translations: inEveryLocale('Use <b>bold</b>'),
                        },
                    },
                    // Markup whose text compiles to a bare call, with no fragment around it.
                    terse: {
                        key: {
                            placeholders: { b: { type: 'markup' } },
                            translations: inEveryLocale('<b>bold</b>'),
                        },
                    },
                    // The characters, not a tag: the extension follows what the catalog declares.
                    talkative: { key: { translations: inEveryLocale('Press <> to continue') } },
                }),
                null,
                EMIT,
            );

            expect([...files.keys()].sort()).toEqual(['plain.ts', 'rich.tsx', 'talkative.ts', 'terse.tsx']);
        });

        it('names the draft a bake read in the header, and nothing else in the module', async () => {
            const namespaces: Fixture = { ns: { key: { translations: inEveryLocale('Hello') } } };

            const fromDraft = await generate(catalog(namespaces), 'my-draft', EMIT);
            const fromMaster = await generate(catalog(namespaces), null, EMIT);

            expect(fromDraft.get('ns.ts')).toBe(
                fromMaster
                    .get('ns.ts')
                    ?.replace(
                        '@generated by `translations-codegen` —',
                        '@generated by `translations-codegen` from the draft my-draft —',
                    ),
            );
        });

        it('keeps a comment terminator in either documented text without ending the JSDoc', async () => {
            // `generate` runs the emitted source through a parser, so a broken comment would throw
            // here rather than reach the assertion.
            const source = await emit({
                ns: {
                    key: {
                        description: 'Describes a comment */ terminator',
                        translations: inEveryLocale('Ends a comment */ here'),
                    },
                },
            });

            expect(source).toContain(' * "Ends a comment *\\/ here"');
            expect(source).toContain(' * Describes a comment *\\/ terminator');
        });

        it('wraps a long description to the print width, and leaves the English on one line', async () => {
            const english = `Unbroken, ${'and it runs on, '.repeat(10)}to the end.`;
            // One-character words fill every line to the last column the width allows, so a doc line
            // a character past the print width shows up here rather than waiting for prose to reach it.
            const description = 'x '.repeat(200).trim();

            const source = await emit({ ns: { key: { description, translations: inEveryLocale(english) } } });

            const carried = source.split('\n').filter((line) => line.startsWith('     * x'));
            expect(carried.length).toBeGreaterThan(1);
            expect(Math.max(...carried.map((line) => line.length))).toBe(120);
            expect(carried.map((line) => line.replace('     * ', '')).join(' ')).toBe(description);
            expect(source.split('\n')).toContain(`     * "${english}"`);
        });

        it("follows the app's own indent and print width", async () => {
            const description = 'x '.repeat(200).trim();

            const source = await emit(
                { ns: { key: { description, translations: inEveryLocale('Hello') } } },
                { ...EMIT, format: { printWidth: 80, singleQuote: true, tabWidth: 2 } },
            );

            const carried = source.split('\n').filter((line) => line.startsWith('   * x'));
            expect(Math.max(...carried.map((line) => line.length))).toBe(80);
            expect(source).toContain('\n  readonly key: string;\n');
        });

        it('drops the blank line where a key carries no description at all', async () => {
            const source = await emit({ ns: { key: { description: '', translations: inEveryLocale('Hello') } } });

            expect(source).toContain('    /**\n     * "Hello"\n     *\n     * @key key\n     */\n');
        });
    });

    describe('failing closed', () => {
        const throwsOn = async (namespaces: Fixture): Promise<string> => {
            try {
                await emit(namespaces);
            } catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
            throw new Error('expected generate to throw');
        };

        it('throws on an ICU node it has no case for', async () => {
            const message = await throwsOn({
                ns: {
                    share: {
                        placeholders: { amount: { type: 'number' } },
                        translations: inEveryLocale('{amount, number, ::percent} sold'),
                    },
                },
            });

            expect(message).toContain('ns/share (de)');
            expect(message).toContain('no case for ICU node type');
        });

        it('throws on a placeholder type it has no TypeScript type for', async () => {
            const message = await throwsOn({
                ns: {
                    starts: {
                        placeholders: { when: { type: 'dateTime' } },
                        translations: inEveryLocale('Starts soon'),
                    },
                },
            });

            expect(message).toBe('ns/starts: no TypeScript type for placeholder type dateTime');
        });

        it('throws on a pattern that uses a placeholder the catalog does not declare', async () => {
            const message = await throwsOn({
                ns: { key: { placeholders: { name: { type: 'text' } }, translations: inEveryLocale('Hi {nmae}') } },
            });

            expect(message).toContain('{nmae}, which the catalog does not declare');
        });

        it('throws when a pattern uses a placeholder as something other than its declared type', async () => {
            const message = await throwsOn({
                ns: {
                    key: {
                        placeholders: { count: { type: 'text' } },
                        translations: inEveryLocale('{count, plural, other {many}}'),
                    },
                },
            });

            expect(message).toContain('{count} is declared text, but the pattern uses it as number or integer');
        });

        it('throws when a key is missing a locale the catalog carries elsewhere', async () => {
            const message = await throwsOn({
                ns: {
                    complete: { translations: { de: 'Hallo', en: 'Hello' } },
                    pending: { translations: { en: 'Bye' } },
                },
            });

            expect(message).toBe('ns/pending: no de translation');
        });

        it('throws when a key has no English to document its member with', async () => {
            const message = await throwsOn({ ns: { key: { translations: { de: 'Hallo' } } } });

            expect(message).toBe('ns/key: no en translation to document the member with');
        });

        it('throws on a plural or select with no other branch to fall back to', async () => {
            const message = await throwsOn({
                ns: {
                    key: {
                        placeholders: { count: { type: 'integer' } },
                        translations: inEveryLocale('{count, plural, one {one} two {two}}'),
                    },
                },
            });

            expect(message).toContain('has no value to fall back to');
        });

        it('throws when two keys camelCase to the same member', async () => {
            const message = await throwsOn({
                ns: {
                    'list-total': { translations: inEveryLocale('Total') },
                    'list.total': { translations: inEveryLocale('Total') },
                },
            });

            expect(message).toBe('ns: keys list-total and list.total both name the member listTotal');
        });
    });

    describe('in an app', () => {
        const everyShape: Fixture = {
            'library-page': {
                'books.summary': {
                    placeholders: { numberOfBooks: { type: 'integer' }, pages: { type: 'text' } },
                    translations: inEveryLocale(
                        '{numberOfBooks, plural, one {# book, {pages} pages} other {# books, {pages} pages}}',
                    ),
                },
                'borrow-button-label': { translations: inEveryLocale('Borrow') },
                'loan-expired': {
                    placeholders: { HomeLink: { type: 'markup' } },
                    translations: inEveryLocale('Go back to the <HomeLink>homepage</HomeLink>, please.'),
                },
            },
            'ui': {
                availability: {
                    placeholders: { kind: { cases: ['free', 'sold-out'], exhaustive: true, type: 'select' } },
                    translations: inEveryLocale('{kind, select, free {Available} other {Sold out}}'),
                },
            },
        };

        it('type-checks against the runtime and the Locale the app declares', async () => {
            const project = createTestProject();
            try {
                const files = await generate(catalog(everyShape), null, EMIT);

                expect(typeErrors(project.tsconfig, project.directory, files)).toEqual([]);
            } finally {
                project.remove();
            }
        });

        it("is what the app's own oxfmt writes, read from the app's own config", async () => {
            const project = createTestProject({
                '.oxfmtrc.json': JSON.stringify({
                    $schema: './node_modules/oxfmt/configuration_schema.json',
                    ignorePatterns: ['dist/'],
                    printWidth: 100,
                    quoteProps: 'consistent',
                    singleQuote: true,
                    tabWidth: 3,
                }),
                'translations-codegen.config.json': JSON.stringify({
                    app: 'web',
                    localeModule: '../locale',
                    outDir: 'src/generated',
                }),
            });
            try {
                const { emit: options } = loadProject(project.root);
                const files = await generate(catalog(everyShape), null, options);

                for (const [name, source] of files) {
                    // The real binary, finding the config the way `oxfmt` in an app finds it.
                    const formatted = execFileSync(OXFMT, [`--stdin-filepath=src/generated/${name}`], {
                        cwd: project.root,
                        encoding: 'utf8',
                        input: source,
                    });
                    expect(formatted).toBe(source);
                }
                expect(files.get('ui.ts')).toContain('\n   readonly availability:');
            } finally {
                project.remove();
            }
        });
    });
});
