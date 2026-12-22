import './Avatar.css';

/* 12 characters × 8 neon colours = 96 combos. One sprite; colour is a
   tint parameter only. */
const COLORS = [
  '#FF6B6B',
  '#FFB020',
  '#35D0A5',
  '#4DA3FF',
  '#B78CFF',
  '#FF7FB0',
  '#7FE57F',
  '#FFD93D',
];

export function Avatar({
  id,
  color,
  size = 32,
  online,
  name,
}: {
  id: number;
  color: number;
  size?: number;
  online?: boolean;
  name: string;
}) {
  const glyph = Math.max(0, Math.min(11, id | 0));
  const tint = COLORS[Math.max(0, Math.min(7, color | 0))] ?? COLORS[0]!;
  return (
    <span
      className="av"
      style={{ width: size, height: size, ['--av-tint' as string]: tint }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <use href={`#yn-av-${glyph}`} />
      </svg>
      {online !== undefined && (
        <span
          className={online ? 'av-on' : 'av-off'}
          title={online ? 'Online' : 'Away'}
        />
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}
