import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PrivacySettings, { PrivacyGate } from '../components/PrivacySettings';
import { defaultNotice } from '../domain/tenantPrivacy';

const { state, api } = vi.hoisted(() => ({ state: { data: null, error: '', busy: false, run: vi.fn(), refresh: vi.fn() }, api: { post: vi.fn(), put: vi.fn() } }));
vi.mock('../context/CloudAuthContext', () => ({ useCloudAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../context/PrivacyContext', () => ({ usePrivacy: () => state }));
vi.mock('../utils/api', () => ({ api, API_BASE_URL: '/api', sessionFetch: vi.fn() }));
function show(component, path = '/') { return render(<MemoryRouter initialEntries={[path]}>{component}</MemoryRouter>); }
beforeEach(() => {
    vi.clearAllMocks();
    state.error = ''; state.busy = false;
    state.run.mockImplementation(action => action());
    state.data = { current: { version: 'v1', text: 'Vollständiger Vertrag mit Anlagen.', sha256: 'hash', canAccept: false }, canSign: true, required: false, acceptances: [], controller: { name: 'Müller', address: 'Straße 1\nKöln', email: 'm@example.invalid', representative: '' }, template: defaultNotice() };
});
describe('Landlord privacy settings', () => {
    it('shows a full downloadable draft without offering acceptance or blocking existing data', () => {
        show(<PrivacyGate><span>Bestandsdaten</span><PrivacySettings /></PrivacyGate>);
        expect(screen.getByText('Bestandsdaten')).toBeVisible();
        expect(screen.getByText(/Entwurf – nicht zum Abschluss/)).toBeVisible();
        fireEvent.click(screen.getByText('Vollständigen AVV einschließlich Anlagen lesen'));
        expect(screen.getByText('Vollständiger Vertrag mit Anlagen.')).toBeVisible();
        expect(screen.queryByRole('button', { name: 'AVV verbindlich abschließen' })).not.toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'AVV als Text herunterladen' })).toHaveAttribute('href', '/api/privacy/avv');
        expect(screen.getByRole('link', { name: 'Datenschutzerklärung von Domus' })).toHaveAttribute('href', '/datenschutz.html');
    });
    it.each(['Neukonto', 'Bestandskonto'])('shows the AVV before data entry for %s when a release is available', () => {
        Object.assign(state.data, { required: true, current: { ...state.data.current, canAccept: true } });
        show(<PrivacyGate><button>Mieter anlegen</button></PrivacyGate>);
        expect(screen.queryByRole('button', { name: 'Mieter anlegen' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'AVV verbindlich abschließen' })).toBeDisabled();
        expect(screen.getByLabelText('Name / Firma')).toHaveValue('Müller');
        expect(screen.getByText(/Bestehende Daten bleiben erhalten/)).toBeVisible();
    });
    it('requires an explicit contract declaration and suppresses repeated clicks', async () => {
        state.data.current.canAccept = true;
        let finish;
        api.post.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
        show(<PrivacySettings contractOnly />);
        const button = screen.getByRole('button', { name: 'AVV verbindlich abschließen' });
        fireEvent.click(screen.getByRole('checkbox'));
        expect(button).toBeEnabled();
        fireEvent.click(button); fireEvent.click(button);
        expect(api.post).toHaveBeenCalledOnce();
        expect(api.post).toHaveBeenCalledWith('/privacy/accept', expect.objectContaining({ confirmed: true, version: 'v1', controller: state.data.controller }));
        finish({});
        await waitFor(() => expect(state.refresh).toHaveBeenCalledOnce());
    });
    it('keeps the original accepted version downloadable after a version change', () => {
        state.data.acceptances = [{ version: 'old', user_id: 'owner', accepted_at: '2026-11-18T12:00:00Z', controller: { name: 'Müller' } }];
        show(<PrivacySettings contractOnly />);
        expect(screen.getByText(/Abgeschlossen am/)).toHaveTextContent('18.11.2026');
        expect(screen.getByRole('link', { name: 'Akzeptierte Fassung und Abschlussnachweis (Text)' })).toHaveAttribute('href', '/api/privacy/contracts/old');
    });
    it('lists missing information and requires actual-processing choices before PDF export', async () => {
        state.data.template = defaultNotice({ name: 'Müller', address: 'Straße 1', email: 'm@example.invalid' });
        show(<PrivacySettings />);
        const pdf = screen.getByRole('button', { name: 'Als PDF herunterladen' });
        expect(pdf).toBeDisabled();
        for (const [label, value] of [['Tatsächliche Empfänger / Empfängerkategorien', 'Tatsächliche Dienstleister'], ['Speicherdauer oder konkrete Kriterien', 'Konkrete Kriterien'], ['Zuständige Datenschutzaufsicht und Kontakt / Beschwerdeweg', 'Behörde mit Kontakt']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
        for (const label of ['Datenschutzbeauftragter', 'Übermittlungen in Drittländer', 'Automatisierte Entscheidungen einschließlich Profiling']) fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value: 'no' } });
        fireEvent.click(screen.getByRole('checkbox'));
        expect(pdf).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Vorlage speichern' }));
        await waitFor(() => expect(api.put).toHaveBeenCalledWith('/privacy/template', expect.objectContaining({ name: 'Müller', reviewed: true })));
        fireEvent.change(screen.getByLabelText('Vollständige Anschrift'), { target: { value: 'Geändert' } });
        expect(pdf).toBeDisabled();
    });
});
