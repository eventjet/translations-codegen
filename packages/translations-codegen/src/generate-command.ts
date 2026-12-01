import { bake } from './bake';
import type { Project } from './config';
import { findDeadKeys } from './dead-keys';
import { readCatalog } from './ejt';
import { messageOf } from './errors';

/**
 * A report, and nothing else — not the exit code, not a check, not the build. "Nothing calls this
 * key" is a fact about master, while this runs on a branch that may never merge, and the only action
 * it invites is `ejt remove key`, which drops the key from every sibling locale file through an
 * auto-merging, zero-review pull request. Its own failure is printed for the same reason.
 */
function reportDeadKeys(project: Project): void {
    try {
        const dead = findDeadKeys(project.tsconfig, project.directory);
        if (dead.length === 0) {
            console.log('Every key is called from outside a test.');
            return;
        }
        console.log(`Nothing outside a test calls ${dead.length} key${dead.length === 1 ? '' : 's'}:`);
        console.log(dead.map(({ namespace, key }) => `  ${namespace}/${key}`).join('\n'));
    } catch (error) {
        // Loud enough to tell a broken report from a clean one, on the stream the exit code ignores.
        console.error(`Looked for dead keys and could not: ${messageOf(error)}`);
    }
}

/**
 * `translations-codegen generate`: bakes the catalog into the app's generated modules.
 *
 * The draft is never inferred from the git branch, even though `ejt`'s own draft commands do exactly
 * that. A submitted draft's branch can linger, and inferring would re-stamp the marker on the very
 * bake that exists to clear it.
 */
export async function generateCommand(project: Project, draft: string | null): Promise<void> {
    if (draft === '') {
        throw new Error('--draft takes the name of a draft');
    }
    const source = draft === null ? 'master' : `the draft ${draft}`;
    const { modules, pruned } = await bake(project.directory, readCatalog(project.app, draft), draft, project.emit);
    console.log(`Baked ${modules.length} namespace${modules.length === 1 ? '' : 's'} from ${source}.`);
    if (pruned.length > 0) {
        console.log(`Pruned ${pruned.join(', ')}.`);
    }
    if (draft === null) {
        // A draft is baked before the code calling its new keys is written, so every key the draft
        // just added would print as dead at the one moment it is certain to be.
        reportDeadKeys(project);
    } else {
        console.log('Every module says so in its header. Bake from master again before committing.');
    }
}
