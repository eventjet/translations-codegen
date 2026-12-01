#!/usr/bin/env node
import { loadProject } from './config';
import { messageOf } from './errors';
import { generateCommand } from './generate-command';
import { refreshCommand } from './refresh-command';
import { parseArgs } from 'node:util';

const USAGE = `Usage:
  translations-codegen generate [--draft <name>]   Bake the catalog into the generated modules
  translations-codegen refresh                     Take upstream text into them in a production build`;

function main(): Promise<void> {
    const { positionals, values } = parseArgs({
        allowPositionals: true,
        options: { draft: { type: 'string' } },
    });
    const [command, ...rest] = positionals;
    if (command === undefined || rest.length > 0) {
        throw new Error(USAGE);
    }
    switch (command) {
        case 'generate':
            return generateCommand(loadProject(process.cwd()), values.draft ?? null);
        case 'refresh':
            if (values.draft !== undefined) {
                throw new Error('refresh reads master only; --draft is for generate');
            }
            return refreshCommand(loadProject(process.cwd()));
        default:
            throw new Error(USAGE);
    }
}

try {
    await main();
} catch (error) {
    console.error(messageOf(error));
    process.exitCode = 1;
}
