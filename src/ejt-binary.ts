import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

const RELEASES = 'https://api.github.com/repos/eventjet/eventjet-translations-cli/releases';
/**
 * Pinned, so two deploys of one commit read the catalog with the same tool, and an upgrade is a
 * reviewed release of this package rather than whatever release is newest when the build runs.
 */
const EJT_VERSION = '1.9.0';
const CHECKSUMS = 'checksums.txt';
const EXECUTABLE = 0o755;
/** Every GitHub REST call needs one. */
const USER_AGENT = '@eventjet/translations-codegen';

/** The archives this can unpack. Windows ships a `.zip`, and nothing here unpacks one. */
const PLATFORMS = new Set(['darwin', 'linux']);
/** Go's name for a processor, which is not always Node's. */
const ARCHITECTURES: Readonly<Record<string, string>> = { arm64: 'arm64', x64: 'amd64' };

const releaseSchema = z.object({
    assets: z.array(z.object({ name: z.string(), url: z.string() })),
    tag_name: z.string(),
});

type Release = z.infer<typeof releaseSchema>;

/** The release archive for one machine. */
export function assetName(version: string, platform: string, architecture: string): string {
    const processor = ARCHITECTURES[architecture];
    if (!PLATFORMS.has(platform) || processor === undefined) {
        throw new Error(`no ejt release archive for ${platform} ${architecture}`);
    }
    return `ejt_${version}_${platform}_${processor}.tar.gz`;
}

/** `checksums.txt` is one `<sha256>  <file>` line per archive. */
export function checksumOf(checksums: string, asset: string): string {
    for (const line of checksums.split('\n')) {
        const [hash, name] = line.split(/\s+/u);
        if (name === asset && hash !== undefined) {
            return hash;
        }
    }
    throw new Error(`${CHECKSUMS} names no ${asset}`);
}

/**
 * The pinned `ejt`, at a path the caller can run. `ejt` is Go, ships as archives on a private
 * repository and is not on npm, so it can be neither a dependency nor vendored. The cache directory
 * is keyed by version, so a build whose cache survives downloads an archive only after the pin
 * moves.
 */
export async function downloadEjt(cacheDirectory: string, token: string): Promise<string> {
    const binary = join(cacheDirectory, EJT_VERSION, 'ejt');
    if (existsSync(binary)) {
        return binary;
    }
    const response = await request(`${RELEASES}/tags/v${EJT_VERSION}`, token, 'application/vnd.github+json');
    const release = releaseSchema.parse(await response.json());
    const name = assetName(EJT_VERSION, process.platform, process.arch);
    const [checksums, archive] = await Promise.all([
        download(release, CHECKSUMS, token),
        download(release, name, token),
    ]);
    const expected = checksumOf(checksums.toString('utf8'), name);
    const actual = createHash('sha256').update(archive).digest('hex');
    if (actual !== expected) {
        throw new Error(`${name} hashes to ${actual}, and ${CHECKSUMS} says ${expected}`);
    }
    unpack(archive, name, binary);
    // The cache is capped and shared with the framework's own, so the ejt an earlier pin left behind
    // is dropped.
    for (const entry of readdirSync(cacheDirectory)) {
        if (entry !== EJT_VERSION) {
            rmSync(join(cacheDirectory, entry), { force: true, recursive: true });
        }
    }
    return binary;
}

/**
 * Into the cache directory rather than a temporary one, so the rename that publishes the binary is
 * a rename within one filesystem — which is what keeps a half-written binary from ever being
 * visible at a path the next build would trust.
 */
function unpack(archive: Buffer, name: string, binary: string): void {
    const directory = dirname(binary);
    mkdirSync(directory, { recursive: true });
    const staging = mkdtempSync(join(directory, '.staging-'));
    try {
        writeFileSync(join(staging, name), archive);
        execFileSync('tar', ['-xzf', join(staging, name), '-C', staging, 'ejt']);
        chmodSync(join(staging, 'ejt'), EXECUTABLE);
        renameSync(join(staging, 'ejt'), binary);
    } finally {
        rmSync(staging, { force: true, recursive: true });
    }
}

const download = async (release: Release, name: string, token: string): Promise<Buffer> => {
    const asset = release.assets.find((candidate) => candidate.name === name);
    if (asset === undefined) {
        throw new Error(`the ejt release ${release.tag_name} carries no ${name}`);
    }
    // GitHub answers an asset with a redirect to a signed URL on another host, where the credential
    // would be rejected — `fetch` drops `authorization` across origins, which is what makes it work.
    const response = await request(asset.url, token, 'application/octet-stream');
    return Buffer.from(await response.arrayBuffer());
};

async function request(url: string, token: string, accept: string): Promise<Response> {
    const response = await fetch(url, {
        headers: { accept, 'authorization': `Bearer ${token}`, 'user-agent': USER_AGENT },
    });
    if (!response.ok) {
        throw new Error(`GitHub answered ${response.status} ${response.statusText} for ${url}`);
    }
    return response;
}
