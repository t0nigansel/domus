import { createContext, useContext } from 'react';
import { useCloudAuth } from './CloudAuthContext';
import { useAssistant } from '../hooks/useAssistant';

const PrivacyContext = createContext(null);
export function PrivacyProvider({ children }) {
    const auth = useCloudAuth();
    const state = useAssistant('/privacy', !!auth);
    return <PrivacyContext.Provider value={auth ? state : null}>{children}</PrivacyContext.Provider>;
}
// Context hooks are intentionally colocated with their provider.
// eslint-disable-next-line react-refresh/only-export-components
export function usePrivacy() { return useContext(PrivacyContext); }
