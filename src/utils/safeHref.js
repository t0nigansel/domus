const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'blob:']);

// Links can come from stored records or LLM-cited sources; only allow schemes that cannot run script.
export function safeHref(value) {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    try {
        return SAFE_PROTOCOLS.has(new URL(value, window.location.origin).protocol) ? value : undefined;
    } catch {
        return undefined;
    }
}
