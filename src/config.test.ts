import { CONFIG_FILE, loadProject } from './config';
import { createTestProject, type TestProject } from './test-project';
import { join } from 'node:path';

let project: TestProject;

const CONFIG = JSON.stringify({ app: 'web', localeModule: '#/src/locale.ts', outDir: 'src/generated' });

beforeEach(() => {
    project = createTestProject();
});

afterEach(() => {
    project.remove();
});

describe('loadProject', () => {
    it('resolves the paths of the config against the project', () => {
        project.write({ [CONFIG_FILE]: CONFIG });

        expect(loadProject(project.root)).toMatchObject({
            app: 'web',
            directory: join(project.root, 'src', 'generated'),
            emit: { format: {}, localeModule: '#/src/locale.ts' },
            tsconfig: join(project.root, 'tsconfig.json'),
        });
    });

    it('takes the print options of the app, and leaves out the rules that pick files', () => {
        project.write({
            '.oxfmtrc.jsonc': `{\n  // Comments are allowed here.\n  "ignorePatterns": ["dist/"],\n  "overrides": [],\n  "tabWidth": 4,\n}\n`,
            [CONFIG_FILE]: CONFIG,
        });

        expect(loadProject(project.root).emit.format).toEqual({ tabWidth: 4 });
    });

    it('says which file is missing', () => {
        expect(() => loadProject(project.root)).toThrow(`${CONFIG_FILE} is missing from ${project.root}`);
    });

    it('says what is wrong with an invalid config', () => {
        project.write({ [CONFIG_FILE]: JSON.stringify({ app: 'web', outDir: 'src/generated' }) });

        expect(() => loadProject(project.root)).toThrow('localeModule');
    });

    it('refuses a setting it does not know, rather than ignoring a typo', () => {
        project.write({ [CONFIG_FILE]: JSON.stringify({ ...JSON.parse(CONFIG), outdir: 'src/other' }) });

        expect(() => loadProject(project.root)).toThrow('outdir');
    });
});
