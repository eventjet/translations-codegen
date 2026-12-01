import { bake } from './bake';
import type { Catalog } from './catalog';
import { catalog, EMIT, type Fixture } from './catalog-fixture';
import { isProductionBuild, refreshBake } from './refresh';
import { createTestProject, type TestProject } from './test-project';
import { typeErrors } from './typecheck';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const homePage = (keys: Fixture[string]): Catalog => catalog({ 'home-page': keys });
const inEveryLocale = (pattern: string): Record<'de' | 'en', string> => ({ de: pattern, en: pattern });

/** The last markup tag leaving a namespace's text takes the JSX — and the `x` — with it. */
const withMarkup = (pattern: string): Catalog =>
    homePage({ greeting: { placeholders: { b: { type: 'markup' } }, translations: inEveryLocale(pattern) } });

/** A call site of the app, reading `greeting` and nothing else. */
const CALL_SITE = `import { homePage } from './generated/home-page';

export const greeting: string = homePage('en').greeting;
`;

let project: TestProject;

const moduleSource = (): string => readFileSync(join(project.directory, 'home-page.ts'), 'utf8');
const refresh = (fetched: Catalog): ReturnType<typeof refreshBake> =>
    refreshBake(project.directory, fetched, EMIT, (modules) =>
        typeErrors(project.tsconfig, project.directory, modules),
    );

beforeEach(() => {
    project = createTestProject();
});

afterEach(() => {
    project.remove();
});

describe('isProductionBuild', () => {
    it('is a production build', () => {
        expect(isProductionBuild('production')).toBe(true);
    });

    it('is not a preview or pull-request build', () => {
        expect(isProductionBuild('preview')).toBe(false);
    });

    it('is not a build outside Vercel', () => {
        expect(isProductionBuild(undefined)).toBe(false);
    });
});

describe('refreshBake', () => {
    it('takes the text of an upstream edit', async () => {
        await bake(project.directory, homePage({ greeting: { translations: inEveryLocale('Hello') } }), null, EMIT);

        const result = await refresh(homePage({ greeting: { translations: inEveryLocale('Welcome') } }));

        expect(result).toEqual({ changed: ['home-page.ts'], pruned: [], type: 'refreshed' });
        expect(moduleSource()).toContain('Welcome');
    });

    it('renames the module when an edit takes the last markup tag out of a namespace', async () => {
        await bake(project.directory, withMarkup('<b>Hi</b> there'), null, EMIT);

        const result = await refresh(withMarkup('<b>Hi there</b>'));

        expect(result).toEqual({ changed: ['home-page.ts'], pruned: ['home-page.tsx'], type: 'refreshed' });
        expect(readdirSync(project.directory)).toEqual(['home-page.ts']);
    });

    it('takes a key upstream added, which no call site can be broken by', async () => {
        const greeting = { translations: inEveryLocale('Hello') };
        await bake(project.directory, homePage({ greeting }), null, EMIT);

        const result = await refresh(homePage({ farewell: { translations: inEveryLocale('Bye') }, greeting }));

        expect(result).toMatchObject({ type: 'refreshed' });
        expect(moduleSource()).toContain('Bye');
    });

    it('lets a key go that no call site reads', async () => {
        project.write({ 'src/call-site.ts': CALL_SITE });
        const greeting = { translations: inEveryLocale('Hello') };
        await bake(
            project.directory,
            homePage({ farewell: { translations: inEveryLocale('Bye') }, greeting }),
            null,
            EMIT,
        );

        const result = await refresh(homePage({ greeting: { translations: inEveryLocale('Welcome') } }));

        expect(result).toMatchObject({ type: 'refreshed' });
        expect(moduleSource()).toContain('Welcome');
    });

    it('keeps the committed bake when a call site reads a key that is gone upstream', async () => {
        project.write({ 'src/call-site.ts': CALL_SITE });
        await bake(project.directory, homePage({ greeting: { translations: inEveryLocale('Hello') } }), null, EMIT);

        const result = await refresh(homePage({ welcome: { translations: inEveryLocale('Welcome') } }));

        expect(result.type).toBe('rejected');
        expect(result).toMatchObject({ errors: [expect.stringContaining("Property 'greeting' does not exist")] });
        expect(moduleSource()).toContain('Hello');
    });

    it('keeps the committed bake when a key starts taking an argument a call site does not pass', async () => {
        project.write({ 'src/call-site.ts': CALL_SITE });
        await bake(project.directory, homePage({ greeting: { translations: inEveryLocale('Hello') } }), null, EMIT);

        const result = await refresh(
            homePage({
                greeting: { placeholders: { name: { type: 'text' } }, translations: inEveryLocale('Hi {name}') },
            }),
        );

        expect(result).toMatchObject({ errors: [expect.stringContaining('src/call-site.ts')], type: 'rejected' });
        expect(moduleSource()).toContain('Hello');
    });

    it('keeps the committed bake when upstream gains a locale the app does not declare', async () => {
        await bake(project.directory, homePage({ greeting: { translations: inEveryLocale('Hello') } }), null, EMIT);

        const result = await refresh(
            homePage({ greeting: { translations: { de: 'Hallo', en: 'Hello', es: 'Hola' } } }),
        );

        expect(result).toMatchObject({ errors: [expect.stringContaining("'es'")], type: 'rejected' });
        expect(moduleSource()).not.toContain('Hola');
    });

    it('reports no change, and checks nothing, when the committed bake already says what upstream does', async () => {
        const unchanged = homePage({ greeting: { translations: inEveryLocale('Hello') } });
        await bake(project.directory, unchanged, null, EMIT);

        const result = await refreshBake(project.directory, unchanged, EMIT, () => {
            throw new Error('nothing changed, so nothing needs a type check');
        });

        expect(result).toEqual({ changed: [], pruned: [], type: 'refreshed' });
    });
});
