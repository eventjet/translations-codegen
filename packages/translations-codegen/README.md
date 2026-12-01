# @eventjet/translations-codegen

Generates typed TypeScript modules from an app's translations catalog, which it reads through the `ejt` command-line tool. Each namespace in the catalog becomes one module. A component calls a namespace with a locale and gets an object whose members are the namespace's keys. Keys and placeholders are typed, so `tsc` catches an unknown key or a wrong placeholder.

```tsx
import { libraryPage } from './translations/generated/library-page';

const t = libraryPage(locale);

<button>{t.borrowButtonLabel}</button>;
<p>{t.booksSummary({ numberOfBooks: 3, pages: '1,024' })}</p>;
```

The package has two parts:

- The `translations-codegen` command, which writes the modules. It runs at development time and in the app's build.
- The runtime helpers the generated modules call (`formatNumber`, `plural` and `select`). These ship with the app.

## Setup

Install the package and its peer dependencies. The generator formats the modules with the app's own `oxfmt` and type-checks them with the app's own `typescript`.

```bash
pnpm add @eventjet/translations-codegen
pnpm add -D oxfmt typescript
```

Add `translations-codegen.config.json` to the app's root:

```json
{
    "app": "web",
    "localeModule": "@/translations/locale",
    "outDir": "src/translations/generated"
}
```

| Setting        | Meaning                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `app`          | The app in the catalog, as `ejt get catalog --app` names it.                                                          |
| `localeModule` | The module the generated modules import the type `Locale` from, as the generated modules write the import.            |
| `outDir`       | Where the generated modules go. The generator owns every file in this directory and deletes files it did not write.   |
| `tsconfig`     | Optional. The project that the dead-keys report reads and that a refresh type-checks. The default is `tsconfig.json`. |

The app declares its own `Locale` type, for example `export type Locale = 'de' | 'en';`. When the catalog gains a locale that `Locale` does not list, the generated modules stop compiling, and the error names the locale.

Add the commands to the app's `package.json`:

```json
{
    "scripts": {
        "build": "translations-codegen refresh && next build",
        "translations-codegen": "translations-codegen generate"
    }
}
```

## Formatting

The generated modules are formatted with the options in the app's `.oxfmtrc.json` (or `.oxfmtrc.jsonc`), so they pass the app's `oxfmt --check`. Only the top-level options apply. `ignorePatterns` and `overrides` are left out. Without a config file, oxfmt's defaults apply.

## Commands

### `translations-codegen generate`

Reads the whole app from the catalog's master and writes one module per namespace to `outDir`. It deletes the module of a namespace that is gone. Then it lists the keys that no code outside a test reads. The list is only a report: it never fails the command.

`translations-codegen generate --draft <name>` reads an unsubmitted catalog draft instead. Every module names the draft in its header. Generate from master again before committing. An app can stop such a commit with a test that calls `draftOf` on every generated module:

```ts
import { draftOf } from '@eventjet/translations-codegen';

it('commits no module baked from a draft', () => {
    for (const [name, source] of generatedModules()) {
        expect([name, draftOf(source)]).toEqual([name, null]);
    }
});
```

`generate` uses the `ejt` on the developer's `PATH`, with the developer's own login.

### `translations-codegen refresh`

For the app's build to run before it compiles. It does something only in a Vercel production build (`VERCEL_ENV=production`). There, it takes the catalog's latest text into the committed modules, so a reworded string reaches production without a commit in the app.

- It downloads a fixed `ejt` release, set in this package, and caches it in `node_modules/.cache/ejt`.
- It needs the environment variable `TRANSLATIONS_TOKEN`: a GitHub token that can read the translations catalog and the `ejt` releases.
- It type-checks the app with the new modules. If the app doesn't compile with them, for example because a key that the code reads is gone from the catalog, the build keeps the committed modules and the log lists the type errors.
- It never fails the build. If the catalog can't be read, the build keeps the committed modules and logs why.

## Runtime

The generated modules import these from `@eventjet/translations-codegen`:

- `formatNumber(locale, value)` formats a number the way the locale writes it.
- `plural(locale, value, offset, branches)` picks the branch of an ICU `plural`.
- `select(value, branches)` picks the branch of an ICU `select`.

## License

MIT
