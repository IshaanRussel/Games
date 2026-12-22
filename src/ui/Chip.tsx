import type { ReactNode } from 'react';
import './Chip.css';

export function Chip({
  children,
  active = false,
  onClick,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className="chip"
      data-active={active ? 'true' : 'false'}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
