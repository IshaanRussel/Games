import { useEffect, useRef, type ReactNode } from 'react';
import { IconButton } from './IconButton';
import './Dialog.css';

/* role=dialog, aria-modal, focus trap, Esc, focus restore to trigger. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  closeLabel = 'Close',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  closeLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement as HTMLElement | null;
    trigger.current = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>(
      'button, input, [tabindex]'
    );
    first?.focus();
    return () => {
      prevFocus.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = box.current?.querySelectorAll<HTMLElement>(
        'button, input, [tabindex]:not([tabindex="-1"])'
      );
      if (!items || items.length === 0) return;
      const list = Array.from(items);
      const i = list.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      if (e.shiftKey) list[(i - 1 + list.length) % list.length]!.focus();
      else list[(i + 1) % list.length]!.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="dlg-mask" onClick={onClose}>
      <div
        ref={box}
        className="dlg"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dlg-head">
          <h2 className="dlg-title">{title}</h2>
          <IconButton icon="x" label={closeLabel} onClick={onClose} size={36} />
        </div>
        <div className="dlg-body">{children}</div>
      </div>
    </div>
  );
}
