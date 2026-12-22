import { useEffect } from 'react';
import { Router } from './router';
import { Sprite } from './ui/icons/Sprite';
import { Toasts } from './ui/Toast';
import { sessionStore } from './features/auth/useSessionStore';
import { initOnGesture } from './lib/sound';
import { startPresence, stopPresence } from './lib/presence';
import { ErrorBoundary } from './features/shell/ErrorBoundary';

export default function App() {
  useEffect(() => {
    void sessionStore.init();
    initOnGesture();
    return () => stopPresence();
  }, []);

  useEffect(() => {
    const onStoreChange = () => {
      if (sessionStore.getState().profile) startPresence();
      else stopPresence();
    };
    // poll-lite: the store is tiny; check on each auth-relevant event.
    // The store has no external listener API for non-hook consumers, so
    // we piggyback on visibility + interval — presence heartbeats every
    // 45 s anyway.
    const iv = setInterval(onStoreChange, 10_000);
    document.addEventListener('visibilitychange', onStoreChange);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onStoreChange);
    };
  }, []);

  return (
    <>
      <Sprite />
      <ErrorBoundary>
        <Router />
      </ErrorBoundary>
      <Toasts />
    </>
  );
}
