import { KEY_TAG, namespaceOf } from './module-format';
import { compare } from './order';
import { isInside, parseTsconfig } from './tsconfig';
import { dirname, relative } from 'node:path';
import ts from '@typescript/typescript6';

export interface DeadKey {
    readonly namespace: string;
    /** The catalog id, not the member, because camelCase is not reversible. */
    readonly key: string;
}

/**
 * A reference from a spec does not keep a key alive: a component's `t.cancel` and a spec's `t.cancel`
 * are the same member access, so the only thing telling them apart is the file they sit in. An `e2e/`
 * directory the app's tsconfig includes is caught here too. Matched against the path relative to the
 * project, because a checkout under a directory named `test` would otherwise exclude everything.
 */
const TEST_FILE = /(^|[\\/])(__mocks__|__tests__|e2e|tests?)[\\/]|\.(spec|test)\.[cm]?[jt]sx?$/u;

/**
 * The keys of the emitted interfaces that no call site outside a test reaches, by catalog id.
 *
 * One program, one walk: every property access, literal index and destructuring of a name an emitted
 * interface declares is resolved through the checker and marked against the member it lands on, which
 * is what tells two namespaces spelling the same member apart. Per-key `findReferences` gets the same
 * verdicts and re-scans the project for every key, at roughly five times the cost.
 *
 * Blind to a member only ever reached through a value the checker types as something else — an index
 * through a cast, an index whose type is a union of literals, a parameter typed structurally — and to
 * one nothing names at all, as `Object.values` leaves it. A spread is not among them: TypeScript
 * carries the property's own symbol into the spread type. Each blind spot reads as dead, which is the
 * dangerous direction, and is half of why nothing gates on this and why it is unit-tested.
 */
export function findDeadKeys(tsconfigPath: string, generatedDirectory: string): readonly DeadKey[] {
    const root = dirname(tsconfigPath);
    const command = parseTsconfig(tsconfigPath);
    // Diagnostics are never read: a type error somewhere else in the project is not this report's
    // business, and the accesses it does resolve resolve the same either way.
    const program = ts.createProgram({ options: command.options, rootNames: command.fileNames });
    const checker = program.getTypeChecker();
    const { keys, names } = declaredKeys(program, generatedDirectory);
    const reached = new Set<ts.Node>();

    const mark = (symbol: ts.Symbol | undefined): void => {
        for (const declaration of symbol?.declarations ?? []) {
            if (keys.has(declaration)) {
                reached.add(declaration);
            }
        }
    };

    const visit = (node: ts.Node): void => {
        // A set lookup is cheaper than a checker call, so a name no interface declares stops here.
        if (ts.isPropertyAccessExpression(node) && names.has(node.name.text)) {
            mark(checker.getSymbolAtLocation(node.name));
        } else if (isLiteralIndex(node) && names.has(node.argumentExpression.text)) {
            mark(checker.getSymbolAtLocation(node.argumentExpression));
        } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
            const name = nameOf(node.propertyName ?? node.name);
            // The binding name resolves to the local, so the property is read off the pattern's type.
            if (name !== undefined && names.has(name)) {
                mark(checker.getTypeAtLocation(node.parent).getProperty(name));
            }
        }
        ts.forEachChild(node, visit);
    };

    for (const source of program.getSourceFiles()) {
        if (source.isDeclarationFile || program.isSourceFileFromExternalLibrary(source)) {
            continue;
        }
        if (isInside(source.fileName, generatedDirectory) || TEST_FILE.test(relative(root, source.fileName))) {
            continue;
        }
        visit(source);
    }

    return [...keys]
        .filter(([declaration]) => !reached.has(declaration))
        .map(([, key]) => key)
        .toSorted((a, b) => (a.namespace === b.namespace ? compare(a.key, b.key) : compare(a.namespace, b.namespace)));
}

interface Declared {
    /** The declaration node is the identity, because it is what a resolved symbol points back at. */
    readonly keys: ReadonlyMap<ts.Node, DeadKey>;
    /** The members those keys are spelled as, so the walk can skip an access that cannot match. */
    readonly names: ReadonlySet<string>;
}

function declaredKeys(program: ts.Program, directory: string): Declared {
    const keys = new Map<ts.Node, DeadKey>();
    const names = new Set<string>();
    for (const source of program.getSourceFiles()) {
        if (!isInside(source.fileName, directory)) {
            continue;
        }
        const namespace = namespaceOf(relative(directory, source.fileName));
        for (const statement of source.statements) {
            if (!ts.isInterfaceDeclaration(statement)) {
                continue;
            }
            for (const member of statement.members) {
                const name = nameOf(member.name);
                const key = keyTag(member);
                if (name !== undefined && key !== null) {
                    keys.set(member, { key, namespace });
                    names.add(name);
                }
            }
        }
    }
    return { keys, names };
}

type LiteralIndex = ts.ElementAccessExpression & { readonly argumentExpression: ts.StringLiteralLike };

const isLiteralIndex = (node: ts.Node): node is LiteralIndex =>
    ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression);

const nameOf = (name: ts.Node | undefined): string | undefined =>
    name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) ? name.text : undefined;

/** The catalog id the emitter documented a member with, or null where the member carries no tag. */
function keyTag(member: ts.TypeElement): string | null {
    for (const tag of ts.getJSDocTags(member)) {
        if (tag.tagName.text === KEY_TAG) {
            return typeof tag.comment === 'string' ? tag.comment.trim() : null;
        }
    }
    return null;
}
