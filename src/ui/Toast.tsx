/* Toasts: hand-rolled store on useSyncExternalStore. No zustand — the
   Toasts component is eager (App) and zustand cost bundle budget (§15). */
import { useSyncExternalStore } from 'react';
import './Toast.css';

export interface ToastItem {
  id: number;
  text: string; // errors say what broke and what to do
}

let items: ToastItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function push(text: string) {
  const id = nextId++;
  items = [...items, { id, text }];
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, 3200);
}

function drop(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

let nextId = 1;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function pushToast(text: string) {
  push(text);
}

export function Toasts() {
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => items
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast" onClick={() => drop(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
