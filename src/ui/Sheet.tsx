import { useEffect, useRef, type ReactNode } from 'react';
import './Sheet.css';

/* Bottom sheet on mobile, centred panel on desktop (≥1024px). Drag
   handle at top, swipe down to dismiss, max-height 85dvh, internal
   scroll, safe-area inset. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = panel.current?.querySelector<HTMLElement>(
      'button, input, [tabindex]'
    );
    t?.focus();
    return () => prev?.focus?.();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const onDown = (e: React.PointerEvent) => {
    start.current = e.clientY;
  };
  const onMove = (e: React.PointerEvent) => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    if (panel.current && dy > 0) {
      panel.current.style.transform = `translateY(${dy}px)`;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    if (start.current === null) return;
    const dy = e.clientY - start.current;
    start.current = null;
    if (panel.current) panel.current.style.transform = '';
    if (dy > 90) onClose();
  };

  return (
    <div className="sheet-mask" onClick={onClose}>
      <div
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        <div className="sheet-handle" aria-hidden="true" />
        {title ? <h2 className="sheet-title">{title}</h2> : null}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
