import { isInside, parseTsconfig } from './tsconfig';
import { dirname, resolve } from 'node:path';
import ts from '@typescript/typescript6';

/**
 * Type-checks the app as it would be with `modules` in place of whatever `directory` holds on disk,
 * and returns every error, formatted the way `tsc` prints them. Nothing is written: the modules are
 * served to the compiler from memory, and a module on disk that `modules` does not name is hidden
 * from it, as it would be once the bake prunes it.
 */
export function typeErrors(
    tsconfigPath: string,
    directory: string,
    modules: ReadonlyMap<string, string>,
): readonly string[] {
    const command = parseTsconfig(tsconfigPath);
    const virtual = new Map([...modules].map(([name, source]) => [resolve(directory, name), source]));
    const replaced = (file: string): boolean => isInside(resolve(file), directory);
    const disk = ts.createCompilerHost(command.options, true);
    const host: ts.CompilerHost = {
        ...disk,
        fileExists: (file) => (replaced(file) ? virtual.has(resolve(file)) : disk.fileExists(file)),
        getCurrentDirectory: () => dirname(tsconfigPath),
        getSourceFile: (file, language, onError, shouldCreate) => {
            if (!replaced(file)) {
                return disk.getSourceFile(file, language, onError, shouldCreate);
            }
            const source = virtual.get(resolve(file));
            return source === undefined ? undefined : ts.createSourceFile(file, source, language, true);
        },
        readFile: (file) => (replaced(file) ? virtual.get(resolve(file)) : disk.readFile(file)),
    };
    const program = ts.createProgram({
        host,
        options: command.options,
        ...(command.projectReferences === undefined ? {} : { projectReferences: command.projectReferences }),
        rootNames: [...command.fileNames.filter((file) => !replaced(file)), ...virtual.keys()],
    });
    return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.formatDiagnostic(diagnostic, host).trimEnd());
}
