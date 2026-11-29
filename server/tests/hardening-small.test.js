// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { assertZipExpandedSize, csv, documentParts } from '../cloud/assistant-documents.js';
import { assertRuntimeRole, resetRuntimeRoleCheck } from '../cloud/database.js';

const MB = 1024 * 1024;

// Overwrite the declared uncompressed size in every header, as a zip bomb would.
function forgeDeclaredSizes(zip, size) {
    const bytes = zip.slice();
    const view = new DataView(bytes.buffer);
    for (let offset = 0; offset < bytes.length - 4; offset++) {
        const signature = view.getUint32(offset, true);
        if (signature === 0x04034b50) view.setUint32(offset + 22, size, true);
        if (signature === 0x02014b50) view.setUint32(offset + 24, size, true);
    }
    return bytes;
}

describe('DOCX decompression limit', () => {
    it('accepts ordinary archives', () => {
        const zip = zipSync({ 'word/document.xml': strToU8('<w:document>Hallo</w:document>'), '[Content_Types].xml': strToU8('<Types/>') });
        expect(() => assertZipExpandedSize(zip, 8 * MB)).not.toThrow();
    });

    it('measures real output instead of trusting declared sizes', () => {
        const bomb = zipSync({ 'word/document.xml': new Uint8Array(20 * MB) }, { level: 9 });
        expect(bomb.length).toBeLessThan(100 * 1024);
        expect(() => assertZipExpandedSize(bomb, 8 * MB)).toThrow('entpackt zu groß');
        expect(() => assertZipExpandedSize(forgeDeclaredSizes(bomb, 100), 8 * MB)).toThrow('entpackt zu groß');
    });

    it('rejects archives without a valid central directory', () => {
        expect(() => assertZipExpandedSize(strToU8('not a zip at all, definitely not'), 8 * MB)).toThrow('beschädigt');
    });

    it('stops a forged DOCX before mammoth inflates it', async () => {
        const bomb = forgeDeclaredSizes(zipSync({ 'word/document.xml': new Uint8Array(20 * MB) }, { level: 9 }), 100);
        await expect(documentParts({ name: 'bomb.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, bomb))
            .rejects.toThrow('entpackt zu groß');
    });
});

describe('CSV formula neutralization', () => {
    it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=cmd', '\r=cmd'])('prefixes %j', value => {
        expect(csv([{ value }]).split('\r\n')[1]).toBe(`"'${value}"`);
    });
});

describe('runtime database role', () => {
    beforeEach(() => resetRuntimeRoleCheck());
    const db = role => ({ query: vi.fn(async () => ({ rows: role ? [role] : [] })) });

    it('refuses to serve deployed environments with an RLS-bypassing role', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const role of [{ rolsuper: true, rolbypassrls: false }, { rolsuper: false, rolbypassrls: true }, null]) {
            resetRuntimeRoleCheck();
            await expect(assertRuntimeRole(db(role), { DOMUS_ENV: 'production' })).rejects.toMatchObject({ code: 'UNSAFE_DB_ROLE' });
        }
    });

    it('checks the restricted role once and skips local development', async () => {
        const safe = db({ rolsuper: false, rolbypassrls: false });
        await assertRuntimeRole(safe, { DOMUS_ENV: 'preview' });
        await assertRuntimeRole(safe, { DOMUS_ENV: 'preview' });
        expect(safe.query).toHaveBeenCalledOnce();
        const local = db({ rolsuper: true });
        resetRuntimeRoleCheck();
        await assertRuntimeRole(local, { DOMUS_ENV: 'test' });
        expect(local.query).not.toHaveBeenCalled();
    });
});
