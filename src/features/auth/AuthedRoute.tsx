import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSessionStore } from './useSessionStore';
import { Spinner } from '../../ui/Spinner';

export function AuthedRoute({ children }: { children: ReactNode }) {
  const ready = useSessionStore((s) => s.ready);
  const session = useSessionStore((s) => s.session);
  const loc = useLocation();

  if (!ready) {
    return (
      <div className="page-load">
        <Spinner size={28} />
      </div>
    );
  }
  if (!session) {
    return <Navigate to="/sign-in" replace state={{ from: loc.pathname }} />;
  }
  return <>{children}</>;
}
