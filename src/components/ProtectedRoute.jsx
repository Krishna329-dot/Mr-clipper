import { useEffect, useState } from 'react';
import { getCurrentUser, heartbeatSession } from '../auth';

export default function ProtectedRoute({ onNavigate, children }) {
  const [status, setStatus] = useState('checking');
  const [user, setUser] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((res) => {
        if (cancelled) return;
        if (res?.user) {
          setUser(res.user);
          setStatus('authed');
        } else {
          setStatus('unauthed');
          onNavigate('/login');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('unauthed');
        onNavigate('/login');
      });

    return () => {
      cancelled = true;
    };
  }, [onNavigate]);

  useEffect(() => {
    if (status !== 'authed') return undefined;
    let active = true;

    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      heartbeatSession().catch((err) => {
        if (!active) return;
        if (err?.status === 401) {
          setUser(null);
          setStatus('unauthed');
          onNavigate('/login');
        }
      });
    };

    const intervalId = setInterval(ping, 25_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        ping();
      }
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', ping);

    return () => {
      active = false;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', ping);
    };
  }, [status, onNavigate]);

  if (status === 'checking') {
    return (
      <div className="auth-guard-loading" role="status" aria-live="polite">
        <span className="spinner-ring" aria-hidden="true" />
        <span>Checking your session…</span>
      </div>
    );
  }

  if (status !== 'authed' || !user) {
    return null;
  }

  return typeof children === 'function' ? children(user, setUser) : children;
}
