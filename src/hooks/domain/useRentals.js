import { useCallback, useEffect, useState } from 'react';
import { rentalService } from '../../db/services/rentalService';

export function useRentals(refreshAll) {
    const [data, setData] = useState({ rentals: [], leases: [], legacyTenants: [] });
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const refresh = useCallback(async () => {
        const result = await rentalService.request();
        setData(result);
    }, []);
    useEffect(() => {
        refresh().catch(err => setError(err.message)).finally(() => setLoading(false));
    }, [refresh]);
    async function save(endpoint, input, method = 'POST') {
        setBusy(true); setError(''); setMessage('');
        try {
            const result = await rentalService.request(endpoint, input, method);
            if (!endpoint && method === 'POST') {
                setData(previous => ({ ...previous, rentals: [...previous.rentals.filter(rental => rental.id !== result.id), result] }));
            }
            const updates = await Promise.allSettled([refresh(), Promise.resolve().then(refreshAll)]);
            setMessage(updates.some(update => update.status === 'rejected')
                ? 'Gespeichert. Die Anzeige konnte nicht aktualisiert werden. Bitte neu laden.'
                : 'Gespeichert.');
            return result;
        } catch (err) { setError(err.message); return null; }
        finally { setBusy(false); }
    }
    return { ...data, loading, busy, error, message, save, refresh };
}
