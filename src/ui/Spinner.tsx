import './Spinner.css';

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span
      className="spin"
      role="status"
      aria-label="Loading"
      style={{ width: size, height: size }}
    />
  );
}
