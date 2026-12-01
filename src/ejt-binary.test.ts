import { assetName, checksumOf } from './ejt-binary';

/** Two lines shaped like a release's `checksums.txt`: a SHA-256, two spaces, the archive's name. */
const CHECKSUMS = `${'a'.repeat(64)}  ejt_1.5.0_linux_amd64.tar.gz
${'b'.repeat(64)}  ejt_1.5.0_linux_arm64.tar.gz
`;

describe('assetName', () => {
    it('names the archive a Linux build machine downloads', () => {
        expect(assetName('1.5.0', 'linux', 'x64')).toBe('ejt_1.5.0_linux_amd64.tar.gz');
    });

    it('names the archive an Apple Silicon machine downloads', () => {
        expect(assetName('1.5.0', 'darwin', 'arm64')).toBe('ejt_1.5.0_darwin_arm64.tar.gz');
    });

    it('refuses a platform the release ships no tarball for', () => {
        expect(() => assetName('1.5.0', 'win32', 'x64')).toThrow('no ejt release archive for win32 x64');
    });
});

describe('checksumOf', () => {
    it('reads the hash of one archive out of the release checksums', () => {
        expect(checksumOf(CHECKSUMS, 'ejt_1.5.0_linux_arm64.tar.gz')).toBe('b'.repeat(64));
    });

    it('throws when the checksums name no such archive', () => {
        expect(() => checksumOf(CHECKSUMS, 'ejt_1.5.0_linux_riscv64.tar.gz')).toThrow(
            'checksums.txt names no ejt_1.5.0_linux_riscv64.tar.gz',
        );
    });
});
