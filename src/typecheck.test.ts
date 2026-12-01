import { createTestProject, type TestProject } from './test-project';
import { typeErrors } from './typecheck';

let project: TestProject;

beforeEach(() => {
    project = createTestProject({
        'src/call-site.ts': `import { greeting } from './generated/greeting';\n\nexport const text: string = greeting;\n`,
        'src/generated/greeting.tsx': `export const greeting = 'on disk';\n`,
    });
});

afterEach(() => {
    project.remove();
});

describe('typeErrors', () => {
    it('reads the modules it is handed in place of the ones on disk', () => {
        const modules = new Map([['greeting.ts', `export const greeting: number = 1;\n`]]);

        expect(typeErrors(project.tsconfig, project.directory, modules)).toEqual([
            expect.stringMatching(
                /^src\/call-site\.ts\(3,14\): error TS2322: Type 'number' is not assignable to type 'string'\./u,
            ),
        ]);
    });

    it('hides a module on disk that the modules it is handed leave out', () => {
        const modules = new Map([['other.ts', `export const other = 1;\n`]]);

        expect(typeErrors(project.tsconfig, project.directory, modules)).toEqual([
            expect.stringContaining("Cannot find module './generated/greeting'"),
        ]);
    });

    it('finds nothing wrong with a project that compiles', () => {
        const modules = new Map([['greeting.ts', `export const greeting = 'in memory';\n`]]);

        expect(typeErrors(project.tsconfig, project.directory, modules)).toEqual([]);
    });
});
