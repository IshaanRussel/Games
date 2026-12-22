import { Icon, type IconKey } from './icons/Icon';
import './IconButton.css';

interface Props {
  icon: IconKey;
  label: string;
  size?: number;
  onClick?: () => void;
  disabled?: boolean;
}

/* 40×40 target. Every icon button has an accessible name. */
export function IconButton({ icon, label, size = 40, onClick, disabled }: Props) {
  const set = (v: boolean, el: HTMLElement | null) =>
    el?.setAttribute('data-pressed', String(v));

  return (
    <button
      type="button"
      className="iconbtn"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={(e) => set(true, e.currentTarget)}
      onPointerUp={(e) => set(false, e.currentTarget)}
      onPointerLeave={(e) => set(false, e.currentTarget)}
      onPointerCancel={(e) => set(false, e.currentTarget)}
      style={{ width: size, height: size }}
    >
      <Icon name={icon} size={Math.round(size * 0.55)} />
    </button>
  );
}
