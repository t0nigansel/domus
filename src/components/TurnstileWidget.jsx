import { useEffect, useLayoutEffect, useRef } from 'react';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise;

function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    scriptPromise ||= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT_URL;
        script.async = true;
        script.onload = () => resolve(window.turnstile);
        script.onerror = () => { scriptPromise = null; reject(new Error('Die Sicherheitsprüfung konnte nicht geladen werden.')); };
        document.head.appendChild(script);
    });
    return scriptPromise;
}

// Renders Cloudflare Turnstile; resetKey changes after each submit because tokens are single-use.
export default function TurnstileWidget({ siteKey, onToken, onError, resetKey }) {
    const container = useRef(null);
    const callbacks = useRef({ onToken, onError });
    useLayoutEffect(() => { callbacks.current = { onToken, onError }; });
    useEffect(() => {
        let widgetId;
        let active = true;
        loadTurnstile().then(turnstile => {
            if (!active || !container.current) return;
            widgetId = turnstile.render(container.current, {
                sitekey: siteKey,
                callback: token => callbacks.current.onToken(token),
                'expired-callback': () => callbacks.current.onToken(''),
                'error-callback': () => callbacks.current.onToken(''),
            });
        }).catch(error => { if (active) callbacks.current.onError?.(error.message); });
        return () => {
            active = false;
            callbacks.current.onToken('');
            if (widgetId !== undefined) window.turnstile?.remove(widgetId);
        };
    }, [siteKey, resetKey]);
    return <div ref={container} className="turnstile-widget" />;
}
