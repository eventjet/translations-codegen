export const camelCase = (id: string): string =>
    id
        .replaceAll(/[-.]+(.)/gu, (_, character: string) => character.toUpperCase())
        .replace(/^./u, (c) => c.toLowerCase());

export const pascalCase = (id: string): string => camelCase(id).replace(/^./u, (c) => c.toUpperCase());

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u;

export const propertyName = (name: string): string => (IDENTIFIER.test(name) ? name : quote(name));

/** ICU puts no identifier rule on a placeholder name, so one that is not an identifier is indexed. */
export const argAccess = (name: string): string => (IDENTIFIER.test(name) ? `args.${name}` : `args[${quote(name)}]`);

/** The formatter owns quote choice and escaping, so a JSON string literal is enough to hand it. */
export const quote = (text: string): string => JSON.stringify(text);

/** Only three sequences end a template literal or open a substitution. */
export const templateText = (text: string): string => text.replaceAll(/[\\`]/gu, '\\$&').replaceAll('${', '\\${');

/**
 * JSX text cannot carry braces or angle brackets, it decodes `&amp;` and friends, and it collapses
 * newlines into single spaces. A run doing any of those becomes a string expression instead, so a
 * message renders the same whether or not its key declares markup.
 */
export const jsxText = (text: string): string => (/[{}<>&\n\r\t]/u.test(text) ? `{${quote(text)}}` : text);
