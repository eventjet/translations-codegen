export default {
    'packages/translations-codegen/src/**/*.{ts,tsx}': ['pnpm --filter @eventjet/translations-codegen lint --fix'],
    '**/package.json': ['sort-package-json'],
    '**/*.{ts,tsx,json,md,yml,yaml}': ['prettier --write'],
};
