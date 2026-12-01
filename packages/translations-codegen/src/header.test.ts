import { draftOf, header } from './header';

describe('draftOf', () => {
    it('reads the draft a header names', () => {
        expect(draftOf(`${header('my-draft')}export {};\n`)).toBe('my-draft');
    });

    it('reads null from a header baked from master', () => {
        expect(draftOf(`${header(null)}export {};\n`)).toBeNull();
    });

    it('reads null from a file the generator did not write', () => {
        expect(draftOf('export const hello = 1;\n')).toBeNull();
    });
});
