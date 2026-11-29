// Same-origin by default; in development Vite proxies /api to the API server.
import { isCreationRequest, stableJson } from '../domain/idempotency.js';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

let sessionVersion = 0;
const pendingCreations = new Map();
const CREATION_STORAGE_KEY = 'domus:pending-creations:v1';
let creationScope = 'local';
let pendingRestored = false;

function persistPendingCreations() {
    try {
        if (!pendingCreations.size) sessionStorage.removeItem(CREATION_STORAGE_KEY);
        else sessionStorage.setItem(CREATION_STORAGE_KEY, JSON.stringify({
            scope: creationScope,
            entries: [...pendingCreations].map(([signature, { key, body }]) => [signature, { key, body }]),
        }));
    } catch { /* Storage can be blocked or full; same-page retries still work. */ }
}

function restorePendingCreations() {
    if (pendingRestored) return;
    pendingRestored = true;
    try {
        const stored = JSON.parse(sessionStorage.getItem(CREATION_STORAGE_KEY));
        if (stored?.scope === creationScope && Array.isArray(stored.entries)) {
            for (const entry of stored.entries) {
                if (!Array.isArray(entry)) continue;
                const [signature, pending] = entry;
                if (typeof signature === 'string' && typeof pending?.body === 'string' && /^[A-Za-z0-9._:-]{8,200}$/.test(pending?.key || '')) {
                    pendingCreations.set(signature, { key: pending.key, body: pending.body });
                }
            }
        }
        persistPendingCreations();
    } catch { /* Invalid or inaccessible storage must not prevent API calls. */ }
}

export function advanceApiSession() {
    sessionVersion++;
    pendingCreations.clear();
    pendingRestored = true;
    persistPendingCreations();
}

export function setApiSessionIdentity(userId, accountId) {
    const next = JSON.stringify([API_BASE_URL, userId, accountId]);
    if (creationScope !== next) {
        if (pendingRestored) advanceApiSession();
        creationScope = next;
        pendingRestored = false;
    }
    restorePendingCreations();
}

export async function sessionFetch(...args) {
    const version = sessionVersion;
    const response = await fetch(...args);
    if (version === sessionVersion && response.status === 401) window.dispatchEvent(new Event('domus:unauthorized'));
    return response;
}

async function responseError(response) {
    try {
        const result = await response.json();
        if (result.error) return new Error(result.error);
    } catch { /* Fall back to the HTTP status for non-JSON responses. */ }
    return new Error(`API call failed: ${response.statusText}`);
}

function postJson(endpoint, data) {
    const body = JSON.stringify(data);
    const protectedCreation = isCreationRequest('POST', endpoint);
    if (protectedCreation) restorePendingCreations();
    const fields = protectedCreation ? JSON.parse(body) : null;
    if (fields) { delete fields.id; delete fields.createdAt; }
    const signature = protectedCreation ? `${endpoint}\n${stableJson(fields)}` : null;
    let pending = protectedCreation ? pendingCreations.get(signature) : null;
    if (pending?.inFlight) return pending.inFlight;
    if (!pending) {
        pending = { body, key: protectedCreation ? crypto.randomUUID() : null };
        if (protectedCreation) {
            pendingCreations.set(signature, pending);
            // Persist before sending: navigation can interrupt fetch without a catch handler.
            persistPendingCreations();
        }
    }
    const forget = () => {
        if (pendingCreations.get(signature) === pending) {
            pendingCreations.delete(signature);
            persistPendingCreations();
        }
    };
    pending.inFlight = (async () => {
        try {
            const response = await sessionFetch(`${API_BASE_URL}${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(pending.key ? { 'Idempotency-Key': pending.key } : {}) },
                body: pending.body,
            });
            if (!response.ok) {
                if (response.status >= 400 && response.status < 500 && ![408, 409, 429].includes(response.status)) forget();
                throw await responseError(response);
            }
            const result = await response.json();
            forget();
            return result;
        } finally { pending.inFlight = null; }
    })();
    return pending.inFlight;
}

export const api = {
    get: async (endpoint) => {
        const response = await sessionFetch(`${API_BASE_URL}${endpoint}`);
        if (!response.ok) {
            throw await responseError(response);
        }
        return response.json();
    },

    post: postJson,

    put: async (endpoint, data) => {
        const response = await sessionFetch(`${API_BASE_URL}${endpoint}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(data),
        });
        if (!response.ok) {
            throw await responseError(response);
        }
        return response.json();
    },

    delete: async (endpoint) => {
        const response = await sessionFetch(`${API_BASE_URL}${endpoint}`, {
            method: 'DELETE',
        });
        if (!response.ok) {
            throw await responseError(response);
        }
        return response.json();
    }
};
