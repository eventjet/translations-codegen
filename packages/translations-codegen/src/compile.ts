import type { Placeholder } from './catalog';
import type { Entry } from './entries';
import type { Import } from './imports';
import { byFirst } from './order';
import { argAccess, jsxText, propertyName, quote, templateText } from './spelling';
import { TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';

interface Context {
    readonly where: string;
    readonly locale: string;
    readonly placeholders: Readonly<Record<string, Placeholder>>;
    readonly node: boolean;
    /** The expression `#` stands for, set only inside a plural branch. */
    readonly pound: string | null;
    readonly used: Set<Import>;
}

type Literal = { readonly literal: string };
type Part = Literal | { readonly expression: string; readonly standalone: boolean };

/**
 * One locale's message for one key, as the expression the module assigns to its member. Every
 * helper the expression calls is added to `used`.
 */
export function compileMessage(namespace: string, entry: Entry, locale: string, used: Set<Import>): string {
    return body(entry.patterns[locale] ?? [], {
        locale,
        node: entry.returnsNode,
        placeholders: Object.fromEntries(entry.placeholders),
        pound: null,
        used,
        where: `${namespace}/${entry.id} (${locale})`,
    });
}

function declared(name: string, expected: readonly Placeholder['type'][], context: Context): Placeholder {
    const placeholder = context.placeholders[name];
    if (placeholder === undefined) {
        throw new Error(`${context.where}: the pattern uses {${name}}, which the catalog does not declare`);
    }
    if (!expected.includes(placeholder.type)) {
        throw new Error(
            `${context.where}: {${name}} is declared ${placeholder.type}, but the pattern uses it as ${expected.join(' or ')}`,
        );
    }
    return placeholder;
}

function parts(ast: readonly MessageFormatElement[], context: Context): readonly Part[] {
    const out: Part[] = [];
    for (const node of ast) {
        switch (node.type) {
            case TYPE.literal:
                out.push({ literal: node.value });
                break;
            case TYPE.argument: {
                const placeholder = declared(node.value, ['text', 'number', 'integer', 'select'], context);
                // A placeholder the catalog declares numeric is formatted, exactly as `#` is.
                const numeric = placeholder.type === 'number' || placeholder.type === 'integer';
                const argument = argAccess(node.value);
                out.push({
                    expression: numeric ? formatNumberCall(argument, context) : argument,
                    standalone: false,
                });
                break;
            }
            case TYPE.pound:
                if (context.pound === null) {
                    throw new Error(`${context.where}: # stands outside a plural branch`);
                }
                out.push({ expression: formatNumberCall(context.pound, context), standalone: false });
                break;
            case TYPE.plural: {
                declared(node.value, ['number', 'integer'], context);
                const offset = node.offset;
                const value = argAccess(node.value);
                const pound = offset === 0 ? value : `${value} - ${offset}`;
                const branches = branchList(node.options, { ...context, pound });
                context.used.add('plural');
                out.push({
                    expression: `plural(${quote(context.locale)}, ${value}, ${offset}, { ${branches} })`,
                    standalone: true,
                });
                break;
            }
            case TYPE.select: {
                declared(node.value, ['select'], context);
                const branches = branchList(node.options, context);
                context.used.add('select');
                out.push({ expression: `select(${argAccess(node.value)}, { ${branches} })`, standalone: true });
                break;
            }
            case TYPE.tag: {
                declared(node.value, ['markup'], context);
                out.push({
                    expression: `${argAccess(node.value)}(${body(node.children, context)})`,
                    standalone: false,
                });
                break;
            }
            case TYPE.number:
            case TYPE.date:
            case TYPE.time:
            default:
                throw new Error(`${context.where}: the compiler has no case for ICU node type ${node.type}`);
        }
    }
    return out;
}

function branchList(
    options: Readonly<Record<string, { value: readonly MessageFormatElement[] }>>,
    context: Context,
): string {
    if (options.other === undefined) {
        throw new Error(`${context.where}: a plural or select without an other branch has no value to fall back to`);
    }
    // Branch order is not semantic — the runtime looks a branch up by name — so it follows the
    // sort-keys rule like every other emitted object.
    return Object.entries(options)
        .sort(byFirst)
        .map(([name, option]) => `${propertyName(name)}: () => ${body(option.value, context)}`)
        .join(', ');
}

function formatNumberCall(value: string, context: Context): string {
    context.used.add('formatNumber');
    return `formatNumber(${quote(context.locale)}, ${value})`;
}

/**
 * Turns the parts of one message into one expression.
 *
 * A node-returning key never uses a template literal: interpolating an element would stringify it
 * to `[object Object]`. A string-returning key never needs a fragment.
 */
function body(ast: readonly MessageFormatElement[], context: Context): string {
    const compiled = parts(ast, context);
    if (compiled.length === 0) {
        return `''`;
    }
    if (compiled.every(isLiteral)) {
        return quote(compiled.map((part) => part.literal).join(''));
    }
    const [only] = compiled;
    if (compiled.length === 1 && only !== undefined && !isLiteral(only)) {
        if (only.standalone || context.node) {
            return only.expression;
        }
    }
    if (context.node) {
        context.used.add('jsx');
        // Emitted on one line; the formatter wraps it and inserts `{' '}` where a break would
        // otherwise swallow a significant space.
        return `<>${compiled.map((part) => (isLiteral(part) ? jsxText(part.literal) : `{${part.expression}}`)).join('')}</>`;
    }
    return (
        '`' +
        compiled.map((part) => (isLiteral(part) ? templateText(part.literal) : `\${${part.expression}}`)).join('') +
        '`'
    );
}

const isLiteral = (part: Part): part is Literal => 'literal' in part;
