# translations-codegen

Monorepo for Eventjet's translations code generator.

## Packages

- **[@eventjet/translations-codegen](packages/translations-codegen)** - Generates typed TypeScript modules from an app's translations catalog, and holds the runtime helpers those modules call

## Development

Install dependencies:

```bash
pnpm install
```

Build:

```bash
pnpm build
```

Run tests:

```bash
pnpm test
```

Type check:

```bash
pnpm typecheck
```

Lint:

```bash
pnpm lint
```

Find unused code:

```bash
pnpm knip
```

Format:

```bash
pnpm format
```

## Testing in an app

To try changes in an app that depends on this package:

```bash
# In the app
pnpm add /path/to/translations-codegen/packages/translations-codegen

# In packages/translations-codegen
pnpm dev
```

This links the local package and rebuilds it on every change. When you're done, switch back to npm:

```bash
pnpm add @eventjet/translations-codegen
```

## API compatibility

The public API is tracked in `packages/translations-codegen/api/translations-codegen.api.md`. CI fails if the API changes without an update to this file.

**If you changed the API on purpose** (added or removed exports, changed types):

```bash
cd packages/translations-codegen
pnpm build
pnpm api
```

Review the diff in `api/translations-codegen.api.md` and commit it with your changes.

The API report covers the runtime helpers and `draftOf`. The `translations-codegen` command, its options and `translations-codegen.config.json` are public too. A breaking change to them needs a `feat!:` commit as well.

## Releasing

Releases are fully automated via [release-please](https://github.com/googleapis/release-please).

After every merge to `master`, release-please opens or updates a **Release PR** that:

- bumps the `package.json` version
- generates or updates `CHANGELOG.md`

When you're ready to release, **merge the Release PR**. release-please then creates a GitHub Release, and the publish job runs automatically.

### Re-publishing manually

If the publish job is skipped or fails after a release, go to **Actions → Release → Run workflow** and run it on `master`. It publishes the version in `packages/translations-codegen/package.json`.

### Commit message format

release-please picks the version bump from the commit messages, using [Conventional Commits](https://www.conventionalcommits.org/):

| Prefix                                | Version bump | Example                            |
| ------------------------------------- | ------------ | ---------------------------------- |
| `fix:`                                | patch        | `fix: keep a newline in JSX text`  |
| `feat:`                               | minor        | `feat: support date placeholders`  |
| `feat!:` or `BREAKING CHANGE:` footer | major        | `feat!: rename the outDir setting` |

Commits that don't match (for example `chore:`, `docs:`, `test:`, `refactor:`, `perf:`) are left out of the changelog and don't trigger a release on their own.

### Setup

The `NPM_TOKEN` secret must be set in the repository settings.

## License

MIT
