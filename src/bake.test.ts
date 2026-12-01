import { bake, readModules, writeModules } from './bake';
import { catalog, EMIT } from './catalog-fixture';
import { draftOf } from './header';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const greeting = { translations: { en: 'Hello' } };

let directory: string;

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'bake-'));
});

afterEach(() => {
    rmSync(directory, { recursive: true });
});

describe('bake', () => {
    it('writes one module per namespace', async () => {
        const result = await bake(
            directory,
            catalog({ 'home-page': { greeting }, 'event-page': { greeting } }),
            null,
            EMIT,
        );

        expect(readdirSync(directory).toSorted()).toEqual(['event-page.ts', 'home-page.ts']);
        expect(result.modules).toEqual(['event-page.ts', 'home-page.ts']);
        expect(readFileSync(join(directory, 'home-page.ts'), 'utf8')).toContain('export function homePage(');
    });

    it('prunes the module of a namespace that is gone', async () => {
        writeFileSync(join(directory, 'event-page.ts'), 'stale');

        const result = await bake(directory, catalog({ 'home-page': { greeting } }), null, EMIT);

        expect(readdirSync(directory)).toEqual(['home-page.ts']);
        expect(result.pruned).toEqual(['event-page.ts']);
    });

    it('leaves the committed modules as they were when a write fails partway', () => {
        const modules = join(directory, 'generated');
        writeModules(modules, new Map([['event-page.ts', 'committed']]));

        const failing = new Map([
            ['a-page.ts', 'new'],
            ['missing/home-page.ts', 'unwritable'],
        ]);

        expect(() => writeModules(modules, failing)).toThrow(/ENOENT/u);
        expect(readModules(modules)).toEqual(new Map([['event-page.ts', 'committed']]));
        expect(readdirSync(directory)).toEqual(['generated']);
    });

    // Every module, not a file beside them, so staging one module rather than the whole directory
    // still carries the evidence an app's guard reads.
    it('names the draft it read in every module it writes', async () => {
        await bake(directory, catalog({ 'home-page': { greeting }, 'event-page': { greeting } }), 'my-draft', EMIT);

        const drafts = [...readModules(directory).values()].map((source) => draftOf(source));
        expect(drafts).toEqual(['my-draft', 'my-draft']);
    });

    it('clears the draft from the modules when it reads master', async () => {
        await bake(directory, catalog({ 'home-page': { greeting } }), 'my-draft', EMIT);

        await bake(directory, catalog({ 'home-page': { greeting } }), null, EMIT);

        expect(draftOf(readFileSync(join(directory, 'home-page.ts'), 'utf8'))).toBeNull();
    });
});
