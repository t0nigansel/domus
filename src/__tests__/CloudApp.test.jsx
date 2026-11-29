import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import CloudApp from '../CloudApp';

vi.mock('../App', () => ({ default: () => null }));
vi.mock('../pages/McpAccess', () => ({ McpConsent: () => null }));
// The real widget loads Cloudflare's script; the stub hands out a token on click.
vi.mock('../components/TurnstileWidget', () => ({ default: ({ onToken, resetKey }) => <button type="button" data-reset={resetKey} onClick={() => onToken(`token-${resetKey}`)}>Turnstile</button> }));

afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

it('opens public registration and submits the form with a verification hint', async () => {
    window.history.replaceState(null, '', '/?auth=register');
    const fetch = vi.fn(async (url) => {
        if (url === '/api/access') return { ok: true, json: async () => ({ ready: true }) };
        if (url === '/api/session') return { status: 401 };
        return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetch);
    render(<CloudApp />);
    await screen.findByRole('button', { name: 'Registrieren', exact: true });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'public@example.invalid' } });
    fireEvent.change(screen.getByLabelText(/^Passwort/), { target: { value: 'a-long-test-password-345' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Registrieren', exact: true }).closest('form'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Bestätige deine E-Mail-Adresse'));
    expect(fetch).toHaveBeenCalledWith('/api/auth/sign-up/email', expect.objectContaining({
        body: JSON.stringify({ email: 'public@example.invalid', password: 'a-long-test-password-345', name: 'Test User', callbackURL: `${window.location.origin}/?verified=1` }),
    }));
});

it('shows the public introduction with working registration and login destinations', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => url === '/api/access'
        ? { ok: true, json: async () => ({ ready: true }) } : { status: 401 }));
    render(<CloudApp />);
    expect(await screen.findByRole('link', { name: 'Registrieren' })).toHaveAttribute('href', '/?auth=register');
    expect(screen.getByRole('link', { name: 'Anmelden' })).toHaveAttribute('href', '/?auth=login');
    expect(screen.queryByLabelText('Passwort')).not.toBeInTheDocument();
});

it('requires and forwards a Turnstile token when the server enables it', async () => {
    window.history.replaceState(null, '', '/?auth=register');
    const fetch = vi.fn(async (url) => {
        if (url === '/api/access') return { ok: true, json: async () => ({ ready: true, turnstileSiteKey: 'site' }) };
        if (url === '/api/session') return { status: 401 };
        return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetch);
    render(<CloudApp />);
    const submit = await screen.findByRole('button', { name: 'Registrieren', exact: true });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'public@example.invalid' } });
    fireEvent.change(screen.getByLabelText(/^Passwort/), { target: { value: 'a-long-test-password-345' } });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Turnstile' }));
    expect(submit).toBeEnabled();
    fireEvent.submit(submit.closest('form'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Bestätige deine E-Mail-Adresse'));
    const [, init] = fetch.mock.calls.find(([url]) => url === '/api/auth/sign-up/email');
    expect(init.headers['X-Turnstile-Token']).toBe('token-0');
    // Single-use token: a fresh challenge is rendered after the attempt.
    expect(screen.getByRole('button', { name: 'Turnstile' })).toHaveAttribute('data-reset', '1');
});

it('removes the password reset token from the address bar but still uses it', async () => {
    window.history.replaceState(null, '', '/?auth=reset&token=secret-reset-token');
    const fetch = vi.fn(async (url) => {
        if (url === '/api/access') return { ok: true, json: async () => ({ ready: true }) };
        if (url === '/api/session') return { status: 401 };
        return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetch);
    render(<CloudApp />);
    await screen.findByRole('button', { name: 'Passwort speichern' });
    expect(window.location.search).toBe('?auth=reset');
    fireEvent.change(screen.getByLabelText(/^Passwort/), { target: { value: 'a-new-long-password-123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Passwort speichern' }).closest('form'));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/auth/reset-password', expect.anything()));
    const [, init] = fetch.mock.calls.find(([url]) => url === '/api/auth/reset-password');
    expect(JSON.parse(init.body).token).toBe('secret-reset-token');
});
