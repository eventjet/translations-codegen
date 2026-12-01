export default {
    'src/**/*.{ts,tsx}': ['eslint --fix'],
    'package.json': ['sort-package-json'],
    '**/*.{ts,tsx,json,md,yml,yaml}': ['prettier --write'],
};
