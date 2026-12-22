import { Icon, type IconKey } from './icons/Icon';
import './EmptyState.css';

export function EmptyState({
  icon,
  title,
  action,
  onAction,
}: {
  icon: IconKey;
  title: string; // ≤ 12 words + one action
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty">
      <Icon name={icon} size={32} />
      <p>{title}</p>
      {action && onAction ? (
        <button type="button" className="empty-act" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </div>
  );
}
