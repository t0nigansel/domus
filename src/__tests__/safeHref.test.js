import { describe, expect, it } from 'vitest';
import { safeHref } from '../utils/safeHref';

describe('safeHref', () => {
    it.each(['https://example.com/a', 'http://example.com', '/api/files/d1/content', 'blob:http://localhost/123'])('keeps %s', url => {
        expect(safeHref(url)).toBe(url);
    });
    it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', '', null, 42])('drops %j', url => {
        expect(safeHref(url)).toBeUndefined();
    });
});
