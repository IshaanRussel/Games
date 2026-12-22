import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import './Field.css';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode; // e.g. availability result, error text
  error?: boolean;
}

export function Field({ label, hint, error, ...input }: Props) {
  const id = useId();
  return (
    <div className={`field${error ? ' field-err' : ''}`}>
      <label className="field-lab" htmlFor={id}>
        {label}
      </label>
      <input className="field-in" id={id} aria-invalid={error || undefined} {...input} />
      {hint ? (
        <p className="field-hint" role={error ? 'alert' : undefined}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
