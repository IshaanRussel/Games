import './TimerRing.css';

/* A compact 45 s turn timer. r is the SVG radius. */
export function TimerRing({
  seconds,
  total = 45,
  size = 28,
}: {
  seconds: number;
  total?: number;
  size?: number;
}) {
  const r = 10;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, seconds / total));
  const low = seconds <= 10;
  return (
    <span
      className={`t-ring num${low ? ' t-low' : ''}`}
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${Math.ceil(seconds)} seconds left`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle className="t-bg" cx="12" cy="12" r={r} />
        <circle
          className="t-fg"
          cx="12"
          cy="12"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
        />
      </svg>
      <span className="t-num">{Math.ceil(seconds)}</span>
    </span>
  );
}
