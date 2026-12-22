import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import './Cards.css';

/* An invite card in the DM flow: open-match button, Y/N. The match
   state lives in the matches row; the card navigates there. */
export function InviteCard({
  payload,
  body,
}: {
  payload: Record<string, unknown> | null;
  body: string | null;
}) {
  const go = useNavigate();
  const p = payload ?? {};
  const game = (p.game as string) ?? '';
  const matchId = (p.match_id as string) ?? '';
  const status = (p.match_status as string) ?? 'waiting';
  const [left, setLeft] = useState(30);

  useEffect(() => {
    if (status !== 'waiting') return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [status]);

  const label =
    status === 'playing'
      ? 'Open match'
      : status === 'declined'
        ? 'Declined'
        : status === 'finished'
          ? 'Finished'
          : `Join · ${left}s`;

  return (
    <Card className="card-msg">
      <p className="msg-k">Invite · {game}</p>
      <p className="msg-b">{body ?? 'Wants to play.'}</p>
      {matchId ? (
        <div className="msg-act">
          <Button
            size="sm"
            variant="primary"
            disabled={status === 'declined' || status === 'finished'}
            onClick={() => go(`/match/${matchId}`)}
          >
            {label}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/* Auto-inserted after each match: "You won · Tic Tac Toe". */
export function ResultCard({
  payload,
  me,
}: {
  payload: Record<string, unknown> | null;
  me: string;
}) {
  const p = payload ?? {};
  const winner = (p.winner as string) ?? null;
  const game = (p.game as string) ?? '';
  const mine = winner === me;
  const draw = winner === null;
  const line = draw
    ? `Draw · ${game}`
    : mine
      ? `You won · ${game}`
      : `They won · ${game}`;
  return (
    <Card className="card-msg">
      <p className="msg-k">Result</p>
      <p className={`msg-b ${mine ? 'msg-w' : draw ? '' : 'msg-l'}`}>{line}</p>
    </Card>
  );
}
