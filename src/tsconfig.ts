import { isAbsolute, relative } from 'node:path';
import ts from '@typescript/typescript6';

/** The app's `tsconfig.json`, read the way `tsc` reads it, `extends` and `include` resolved. */
export function parseTsconfig(tsconfigPath: string): ts.ParsedCommandLine {
    // Forwarded rather than handed over, so each call keeps `ts.sys` as its receiver.
    const host: ts.ParseConfigFileHost = {
        fileExists: (path) => ts.sys.fileExists(path),
        getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
            throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
        },
        readDirectory: (root, extensions, excludes, includes, depth) =>
            ts.sys.readDirectory(root, extensions, excludes, includes, depth),
        readFile: (path) => ts.sys.readFile(path),
        useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
    };
    const command = ts.getParsedCommandLineOfConfigFile(tsconfigPath, undefined, host);
    if (command === undefined) {
        throw new Error(`${tsconfigPath}: no project to read`);
    }
    return command;
}

export function isInside(file: string, directory: string): boolean {
    const path = relative(directory, file);
    return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}
