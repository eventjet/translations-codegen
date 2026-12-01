import { type DeadKey, findDeadKeys } from './dead-keys';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const TSCONFIG = JSON.stringify({
    compilerOptions: { module: 'esnext', moduleResolution: 'bundler', noEmit: true, strict: true, target: 'es2022' },
    include: ['**/*.ts'],
});

/**
 * Shaped like an emitted module — an interface whose members carry `@key`, and a factory returning
 * it — because that shape is the walk's whole input. The ids deliberately differ from the members
 * they document, so an assertion cannot pass by camelCasing a member back.
 */
const EXAMPLE_PAGE = `
interface ExamplePageMessages {
    /**
     * Cancel
     * @key cancel
     */
    readonly cancel: string;
    /**
     * Continue
     * @key continue-label
     */
    readonly continueLabel: string;
    /**
     * Dismiss
     * @key dismiss.label
     */
    readonly dismissLabel: string;
    /**
     * Hello, {name}
     * @key greeting.text
     */
    readonly greetingText: (args: { name: string }) => string;
    /**
     * Retry
     * @key retry.now
     */
    readonly retryNow: string;
}

const en: ExamplePageMessages = {
    cancel: 'Cancel',
    continueLabel: 'Continue',
    dismissLabel: 'Dismiss',
    greetingText: (args) => \`Hello, \${args.name}\`,
    retryNow: 'Retry',
};

export function examplePage(): ExamplePageMessages {
    return en;
}
`;

/** A second namespace spelling one of the first's members, to pin that the two are told apart. */
const OTHER_PAGE = `
interface OtherPageMessages {
    /**
     * Cancel
     * @key cancel
     */
    readonly cancel: string;
}

const en: OtherPageMessages = { cancel: 'Cancel' };

export function otherPage(): OtherPageMessages {
    return en;
}
`;

const CALL_SITE = `
import { examplePage } from './generated/example-page';

const t = examplePage();
const { greetingText } = t;

export const label = (): string => t.cancel;
export const dismiss = (): string => t['dismissLabel'];
export const greeting = (): string => greetingText({ name: 'Ada' });
`;

const SPEC = `
import { examplePage } from './generated/example-page';

const t = examplePage();

export const testLabel = (): string => t.retryNow;
`;

let root: string;
let directory: string;

const write = (files: Readonly<Record<string, string>>): void => {
    for (const [path, source] of Object.entries(files)) {
        const file = join(directory, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, source);
    }
};

const deadKeys = (): readonly DeadKey[] => findDeadKeys(join(directory, 'tsconfig.json'), join(directory, 'generated'));

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dead-keys-'));
    // The project sits under a segment named like a test directory on purpose: an exclusion read off
    // the absolute path would take every file here for a test, and every key for dead.
    directory = join(root, 'tests', 'project');
    write({
        'call-site.test.ts': SPEC,
        'call-site.ts': CALL_SITE,
        'generated/example-page.ts': EXAMPLE_PAGE,
        'generated/other-page.ts': OTHER_PAGE,
        'tsconfig.json': TSCONFIG,
    });
});

afterEach(() => {
    rmSync(root, { recursive: true });
});

describe('findDeadKeys', () => {
    it('reports the catalog id of every member no call site outside a test reaches', () => {
        expect(deadKeys()).toEqual([
            { key: 'continue-label', namespace: 'example-page' },
            { key: 'retry.now', namespace: 'example-page' },
            { key: 'cancel', namespace: 'other-page' },
        ]);
    });

    it('reads a member reached by destructuring as live', () => {
        expect(deadKeys()).toEqual([
            { key: 'continue-label', namespace: 'example-page' },
            { key: 'retry.now', namespace: 'example-page' },
            { key: 'cancel', namespace: 'other-page' },
        ]);
    });

    it('reads a member reached by a literal index as live', () => {
        expect(deadKeys()).toEqual([
            { key: 'continue-label', namespace: 'example-page' },
            { key: 'retry.now', namespace: 'example-page' },
            { key: 'cancel', namespace: 'other-page' },
        ]);
    });

    it('stops reading a member as dead once a call site outside a test names it', () => {
        write({ 'call-site.ts': `${CALL_SITE}export const retry = (): string => t.retryNow;\n` });

        expect(deadKeys()).toEqual([
            { key: 'continue-label', namespace: 'example-page' },
            { key: 'cancel', namespace: 'other-page' },
        ]);
    });

    // Spelled out rather than left implicit: acting on this report deletes translations, so a shape
    // that reads live-as-dead has to be visible to whoever meets a surprising line of it.
    it('is blind to a member only a structurally typed parameter reaches, and reads it as dead', () => {
        write({
            'call-site.ts':
                `${CALL_SITE}const read = (m: { continueLabel: string }): string => m.continueLabel;\n` +
                `export const wrapped = read(t);\n`,
        });

        expect(deadKeys()).toContainEqual({ key: 'continue-label', namespace: 'example-page' });
    });

    it('reports nothing when every member is reached', () => {
        write({
            'call-site.ts':
                `import { otherPage } from './generated/other-page';\n${CALL_SITE}` +
                `export const retry = (): string => t.retryNow;\n` +
                `export const more = (): string => t.continueLabel;\n` +
                `export const other = (): string => otherPage().cancel;\n`,
        });

        expect(deadKeys()).toEqual([]);
    });
});
