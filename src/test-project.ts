import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const PACKAGE = resolve(import.meta.dirname, '..');

/** What the generated modules import, served from this package's source so no build is needed. */
const TSCONFIG = JSON.stringify({
    compilerOptions: {
        jsx: 'react-jsx',
        module: 'esnext',
        moduleResolution: 'bundler',
        noEmit: true,
        paths: { '@eventjet/translations-codegen': [join(PACKAGE, 'src', 'index.ts')] },
        skipLibCheck: true,
        strict: true,
        target: 'es2022',
    },
    include: ['src'],
});

/** An app as the generator sees one: a tsconfig, a `Locale` and a directory for the modules. */
export interface TestProject {
    readonly root: string;
    readonly tsconfig: string;
    /** Where the generated modules go. */
    readonly directory: string;
    readonly write: (files: Readonly<Record<string, string>>) => void;
    readonly remove: () => void;
}

/**
 * Inside this package rather than the system's temporary directory, so the project resolves `react`
 * and its types from this package's `node_modules`, the way an app resolves its own.
 */
export function createTestProject(files: Readonly<Record<string, string>> = {}): TestProject {
    mkdirSync(join(PACKAGE, 'temp'), { recursive: true });
    const root = mkdtempSync(join(PACKAGE, 'temp', 'project-'));
    const write = (more: Readonly<Record<string, string>>): void => {
        for (const [path, source] of Object.entries(more)) {
            const file = join(root, path);
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file, source);
        }
    };
    write({ 'src/locale.ts': "export type Locale = 'de' | 'en';\n", 'tsconfig.json': TSCONFIG, ...files });
    const directory = join(root, 'src', 'generated');
    mkdirSync(directory, { recursive: true });
    return {
        directory,
        remove: (): void => {
            rmSync(root, { force: true, recursive: true });
        },
        root,
        tsconfig: join(root, 'tsconfig.json'),
        write,
    };
}
