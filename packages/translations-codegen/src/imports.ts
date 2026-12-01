import { quote } from './spelling';

/** The runtime helpers a module's body calls, collected while it is emitted, so its imports name nothing else. */
export type Helper = 'formatNumber' | 'plural' | 'select';

/** Where the generated modules import the runtime helpers from: this package's own entry point. */
const RUNTIME_MODULE = '@eventjet/translations-codegen';

const HELPERS: readonly Helper[] = ['formatNumber', 'plural', 'select'];

/** A generated module must not import what it does not use — an app's lint run fails on it. */
export function imports(used: ReadonlySet<Helper>, returnsNode: boolean, localeModule: string): string {
    const helpers = HELPERS.filter((name) => used.has(name));
    return (
        (returnsNode ? `import type { ReactNode } from 'react';\n` : '') +
        (helpers.length > 0 ? `import { ${helpers.join(', ')} } from ${quote(RUNTIME_MODULE)};\n` : '') +
        `import type { Locale } from ${quote(localeModule)};\n`
    );
}
