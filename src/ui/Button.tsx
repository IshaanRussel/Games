import { useRef, type ReactNode } from 'react';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

interface Props {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
  'aria-label'?: string;
}

/* Pointerdown/pointerup set data-pressed: mobile Safari is unreliable
   with :active. Y and N count as labels; keep labels ≤ 3 words. */
export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  type = 'button',
  disabled = false,
  onClick,
  children,
  ...rest
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const set = (v: boolean) => {
    ref.current?.setAttribute('data-pressed', String(v));
  };

  return (
    <button
      ref={ref}
      type={type}
      className="btn"
      data-variant={variant}
      data-size={size}
      data-block={block ? 'true' : 'false'}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={() => set(true)}
      onPointerUp={() => set(false)}
      onPointerLeave={() => set(false)}
      onPointerCancel={() => set(false)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') set(true);
      }}
      onKeyUp={() => set(false)}
      onBlur={() => set(false)}
      {...rest}
    >
      {children}
    </button>
  );
}
