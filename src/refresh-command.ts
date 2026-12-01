import type { Project } from './config';
import { downloadEjt } from './ejt-binary';
import { readCatalog } from './ejt';
import { messageOf } from './errors';
import { refreshBake } from './refresh';
import { typeErrors } from './typecheck';
import { join } from 'node:path';

const TOKEN = 'TRANSLATIONS_TOKEN';

/**
 * The one build that refreshes the committed bake from upstream, as Vercel names it. A preview build
 * that regenerated would type-check a branch against translations master rather than against what it
 * was reviewed with.
 */
const isProductionBuild = (): boolean => process.env['VERCEL_ENV'] === 'production';

/**
 * Read access to the translations catalog and to `ejt`'s releases. Only the production build needs
 * it: a fresh clone, CI, an agent worktree and a Dependabot pull request all build from the
 * committed bake, and Dependabot gets no secrets at all.
 *
 * Read before `ejt` is, which is what makes a build with no credential say the same thing every
 * time: `ejt` resolves its own token only after its read cache misses, so a credential-less read
 * succeeds on a warm cache and fails on a cold one.
 */
function token(): string {
    const value = process.env[TOKEN] ?? '';
    if (value === '') {
        throw new Error(`${TOKEN} is not set`);
    }
    return value;
}

async function refresh(project: Project): Promise<void> {
    const secret = token();
    // Under `node_modules`, which a build cache such as Vercel's restores, so a release is downloaded
    // once and then reused.
    const binary = await downloadEjt(join(project.root, 'node_modules', '.cache', 'ejt'), secret);
    const catalog = readCatalog(project.app, null, {
        binary,
        environment: { EJT_UPDATE_CHECK: '0', GITHUB_TOKEN: secret },
    });
    const outcome = await refreshBake(project.directory, catalog, project.emit, (modules) =>
        typeErrors(project.tsconfig, project.directory, modules),
    );
    if (outcome.type === 'rejected') {
        // Not a failure: production keeps serving the committed strings, correctly. A change that
        // breaks a call site normally arrives with the app's pull request that adapts the call site,
        // so this build has no business failing over it, and no business acting on it. One that never
        // arrives — a draft whose pull request was closed, a key removed upstream that code here still
        // calls — holds back every reword until the next bake from master is committed, and nothing
        // but this log says so.
        console.error(
            'Translations: the app does not compile against upstream, so the committed bake ships unchanged.',
        );
        console.error(outcome.errors.map((error) => `  ${error}`).join('\n'));
        return;
    }
    const { changed, pruned } = outcome;
    if (changed.length === 0 && pruned.length === 0) {
        console.log('Translations: the committed bake already carries upstream text.');
        return;
    }
    if (changed.length > 0) {
        console.log(`Translations: refreshed ${changed.join(', ')}.`);
    }
    if (pruned.length > 0) {
        console.log(`Translations: pruned ${pruned.join(', ')}, which upstream no longer needs.`);
    }
}

/**
 * `translations-codegen refresh`, for the app's build to run before it compiles. In a production
 * build it takes upstream's latest catalog into the committed modules wherever the app still
 * compiles against it, so a translator's reworded string ships without anyone touching the app.
 * It never fails the build: the committed bake is the floor.
 */
export async function refreshCommand(project: Project): Promise<void> {
    if (!isProductionBuild()) {
        console.log('Translations: not a production build, so the committed bake ships unchanged.');
        return;
    }
    try {
        await refresh(project);
    } catch (error) {
        // A deploy that cannot reach upstream still ships strings that are correct, only older, so it
        // carries on.
        console.error(`Translations: shipping the committed bake — ${messageOf(error)}`);
    }
}
