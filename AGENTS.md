# AGENTS.md

This file provides guidance to AI coding assistants when working with code in this repository.

## Project Overview

**@eventjet/translations-codegen** reads an app's translations catalog through the `ejt` command-line tool and writes one typed TypeScript module per namespace into the app. It also holds the runtime helpers those modules call. Apps depend on it from npmjs.com, so everything in this repository is public: keep catalog content, internal links and credentials out of code, tests, commits and pull requests.

**Structure:** Monorepo (pnpm workspaces) with a single package at `packages/translations-codegen/`

## Common Commands

All commands run from `packages/translations-codegen/`:

```bash
pnpm build              # Build the library (CJS + ESM) and the CLI via tsdown
pnpm dev                # Watch mode with tsdown
pnpm test               # Run tests with Vitest
pnpm test:watch         # Watch mode for tests
pnpm lint               # ESLint
pnpm typecheck          # TypeScript type checking
pnpm clean              # Remove dist/
pnpm api                # Update the API report (api-extractor)
pnpm api:check          # Check for API changes (CI)
```

Root level:

```bash
pnpm build              # Build all packages
pnpm test               # Run all tests
pnpm lint               # Lint all packages
pnpm knip               # Find unused code and dependencies
pnpm format             # Prettier
```

## Architecture (src/)

Two entry points:

- **index.ts** - The library: the runtime helpers (`runtime.ts`) and `draftOf` (`header.ts`). It ships in the apps' bundles, so it must not import anything heavy.
- **cli.ts** - The `translations-codegen` command, with `generate` (`generate-command.ts`) and `refresh` (`refresh-command.ts`). It reads `translations-codegen.config.json` and the app's oxfmt config (`config.ts`).

The generator:

- **ejt.ts** - Runs `ejt get catalog` and validates its payload
- **ejt-binary.ts** - Downloads the pinned `ejt` release for production builds
- **generate.ts** - Turns a catalog into modules; `entries.ts` reads the keys, `interface.ts` writes the messages interface, `compile.ts` compiles each ICU message to an expression, `imports.ts` writes the imports, `spelling.ts` names and quotes things
- **bake.ts** - Reads and writes the app's generated directory
- **refresh.ts** - Decides whether a production build takes upstream's modules, using the app's own type check (`typecheck.ts`)
- **dead-keys.ts** - Reports keys no code outside a test reads

`typescript` and `oxfmt` are peer dependencies on purpose: the generated modules must be formatted by the app's oxfmt and type-checked by the app's TypeScript.

## Testing

- Vitest, test files `*.test.ts(x)` beside the source
- Tests that need an app create one with `createTestProject` (`test-project.ts`), under `packages/translations-codegen/temp/`
- Test fixtures use invented catalog content, never real catalog text

## Code Style

- ESLint with flat config (`eslint.config.js`), typescript-eslint strict type-checked rules
- Prettier: 4-space indents, single quotes, trailing commas, 120 character lines
- Pre-commit hooks via husky + lint-staged run lint and formatting

## Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/). release-please uses them to pick the version bump and write the changelog:

- `fix: <description>` — patch release (bug fix)
- `feat: <description>` — minor release (new feature)
- `feat!: <description>` or `BREAKING CHANGE:` in the footer — major release
- `chore:`, `docs:`, `test:`, `refactor:` — no release

## Releasing

Releases are fully automated. After a merge to `master`, release-please opens a Release PR that bumps `package.json` and updates `CHANGELOG.md`. Merging the Release PR creates the GitHub Release, which triggers the publish to npm.

**Never create GitHub Releases by hand or edit the `package.json` version** — let release-please manage both. The current published version is always in `.release-please-manifest.json`.

If the publish job is skipped or fails, run it by hand via **Actions → Release → Run workflow** on `master`.
