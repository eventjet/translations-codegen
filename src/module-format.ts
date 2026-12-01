/**
 * A namespace's module is `.tsx` exactly when one of its keys returns a node. The dead-keys report
 * reads the namespace back out of the file name, so both directions live here.
 */
export const moduleFileName = (namespace: string, returnsNode: boolean): string =>
    `${namespace}.${returnsNode ? 'tsx' : 'ts'}`;

export const namespaceOf = (fileName: string): string => fileName.replace(/\.tsx?$/u, '');

/** The JSDoc tag that names an interface member's catalog id, written by the emitter and read by the dead-keys report. */
export const KEY_TAG = 'key';
