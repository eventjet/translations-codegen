# AGENTS.md

This file provides guidance to AI coding assistants when working with code in this repository.

## Project Overview

**@eventjet/translations-codegen** reads an app's translations catalog through the `ejt` command-line tool and writes one typed TypeScript module per namespace into the app. It also holds the runtime helpers those modules call. Apps depend on it from npmjs.com, so everything in this repository is public: keep catalog content, internal links and credentials out of code, tests, commits and pull requests.

## Common Commands

All commands run from the repository root:

```bash
pnpm build              # Build the library (CJS + ESM) and the CLI via tsdown
pnpm dev                # Watch mode with tsdown
pnpm test               # Run tests with Vitest
pnpm test:watch         # Watch mode for tests
pnpm lint               # oxlint, type-aware
pnpm typecheck          # TypeScript type checking
pnpm clean              # Remove dist/
pnpm api                # Update the API report (api-extractor)
pnpm api:check          # Check for API changes (CI)
pnpm knip               # Find unused code and dependencies
pnpm format             # oxfmt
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

`oxfmt` is a peer dependency on purpose: the generated modules must be formatted by the app's oxfmt. The compiler API comes from `@typescript/typescript6`, a regular dependency, because the `typescript` 7 package no longer ships it. The repository itself is type-checked with TypeScript 7.

## Testing

- Vitest, test files `*.test.ts(x)` beside the source
- Tests that need an app create one with `createTestProject` (`test-project.ts`), under `temp/`
- Test fixtures use invented catalog content, never real catalog text

## Code Style

- oxlint (`.oxlintrc.json`) with type-aware rules and its type check on; fix the code, never silence a rule
- oxfmt (`.oxfmtrc.json`): 4-space indents, single quotes, 120 character lines
- `tsconfig.json` is strict beyond `strict`: `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature` and friends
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
