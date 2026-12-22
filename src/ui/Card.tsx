import type { ReactNode } from 'react';
import './Card.css';

export function Card({
  children,
  className,
  padded = true,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      className={`card${padded ? ' card-pad' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
