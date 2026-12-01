import { defineConfig } from 'tsdown';

export default defineConfig([
    {
        entry: ['src/index.ts'],
        format: ['cjs', 'esm'],
        dts: true,
        sourcemap: true,
    },
    {
        entry: ['src/cli.ts'],
        format: ['esm'],
        dts: false,
        sourcemap: true,
    },
]);
