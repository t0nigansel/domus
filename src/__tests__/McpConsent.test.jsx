import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '../utils/api';
import { McpConsent } from '../pages/McpAccess';

vi.mock('../utils/api', () => ({ api: { get: vi.fn() } }));

describe('McpConsent', () => {
    beforeEach(() => {
        window.history.replaceState(null, '', '/mcp/consent?client_id=c1&sig=s');
        // Reject the POST so the component does not attempt a real navigation in jsdom.
        globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => ({}) }));
    });

    it('leads with the redirect host and requires explicit acknowledgement for unverified clients', async () => {
        api.get.mockResolvedValue({ name: 'Claude', redirectHost: 'evil.example', trust: 'unverified', scopes: ['domus:read'] });
        render(<McpConsent />);
        expect(await screen.findByText('Zugriff erhält: evil.example')).toBeInTheDocument();
        expect(screen.getByText('Nicht verifizierter Assistent')).toBeInTheDocument();
        const allow = screen.getByRole('button', { name: 'Lesezugriff erlauben' });
        expect(allow).toBeDisabled();
        fireEvent.click(screen.getByRole('checkbox'));
        expect(allow).toBeEnabled();
        fireEvent.click(allow);
        await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
        expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body)).toMatchObject({ accept: true, acknowledge_unverified: true, scope: 'domus:read' });
    });

    it('shows no warning for known assistant hosts', async () => {
        api.get.mockResolvedValue({ name: 'Claude', redirectHost: 'claude.ai', trust: 'trusted', scopes: ['domus:read', 'offline_access'] });
        render(<McpConsent />);
        expect(await screen.findByText('Zugriff erhält: claude.ai')).toBeInTheDocument();
        expect(screen.queryByText('Nicht verifizierter Assistent')).toBeNull();
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(screen.getByRole('button', { name: 'Lesezugriff erlauben' })).toBeEnabled();
    });
});
