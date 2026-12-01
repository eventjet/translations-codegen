import type { Placeholder } from './catalog';
import type { Entry } from './entries';
import type { Import } from './imports';
import { propertyName, quote } from './spelling';

/**
 * The messages interface of one namespace. Every member carries a JSDoc whose `@key` names its
 * catalog id, which is how the dead-keys report maps a member back to a key.
 *
 * `docWidth` is how much of a line a JSDoc line may fill after its indent and star.
 */
export function emitInterface(
    namespace: string,
    name: string,
    entries: readonly Entry[],
    docWidth: number,
    used: Set<Import>,
): string {
    let source = `interface ${name} {\n`;
    for (const entry of entries) {
        source += docComment(entry, docWidth);
        if (entry.placeholders.length === 0) {
            source += `readonly ${entry.member}: string;\n`;
            continue;
        }
        const args = entry.placeholders
            .map(
                ([name, placeholder]) =>
                    `${propertyName(name)}: ${argType(placeholder, `${namespace}/${entry.id}`, used)}`,
            )
            .join('; ');
        // Property syntax, not method syntax: `readonly` cannot be written on a method member, and
        // a locale object is a process-wide singleton an assignment would rewrite for every render.
        if (entry.returnsNode) {
            used.add('ReactNode');
        }
        source += `readonly ${entry.member}: (args: { ${args} }) => ${entry.returnsNode ? 'ReactNode' : 'string'};\n`;
    }
    return source + '}\n';
}

// The catalog's placeholder vocabulary, mapped to TypeScript. Nothing here reads an ICU pattern:
// the declared type is the contract, and the patterns are checked against it.
function argType(placeholder: Placeholder, where: string, used: Set<Import>): string {
    switch (placeholder.type) {
        case 'text':
            return 'string';
        case 'number':
        case 'integer':
            return 'number';
        case 'select': {
            const cases = placeholder.cases.map(quote).join(' | ');
            // An open set can carry a value nobody declared, and `string & {}` keeps the declared
            // cases in the editor's completion list while accepting one.
            return placeholder.exhaustive === true ? cases : `${cases} | (string & {})`;
        }
        case 'markup':
            used.add('ReactNode');
            return '(children: ReactNode) => ReactNode';
        case 'dateTime':
        default:
            throw new Error(`${where}: no TypeScript type for placeholder type ${placeholder.type}`);
    }
}

/**
 * Three blocks, a blank line apart: the English in quotes, the catalog's description, then the id.
 * The English keeps a line of its own however long it runs, because it is the message and a reader
 * searching the module for a string expects to find it whole; the description is prose, so it wraps.
 * Nothing upstream rejects an empty description, and a key without one loses its block entirely.
 */
function docComment(entry: Entry, docWidth: number): string {
    const blocks = [[`"${prose(entry.english)}"`], wrapped(prose(entry.description), docWidth), [`@key ${entry.id}`]];
    const lines = blocks
        .filter((block) => block.length > 0)
        .flatMap((block, index) => (index === 0 ? block : ['', ...block]));
    return `/**\n${lines.map((line) => ` *${line === '' ? '' : ` ${line}`}\n`).join('')} */\n`;
}

/** A block comment has no escape, so a terminator inside one is broken up, not dropped. */
const prose = (text: string): string => text.replaceAll('*/', '*\\/').replace(/\s+/g, ' ').trim();

/** Greedy wrapping. A word with no room left on any line takes one of its own rather than breaking. */
function wrapped(text: string, width: number): readonly string[] {
    const lines: string[] = [];
    for (const word of text === '' ? [] : text.split(' ')) {
        const line = lines[lines.length - 1];
        if (line === undefined || line.length + 1 + word.length > width) {
            lines.push(word);
            continue;
        }
        lines[lines.length - 1] = `${line} ${word}`;
    }
    return lines;
}
