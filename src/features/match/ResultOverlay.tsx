/* ResultOverlay — full-bleed in the game's skin (§12.7). Big display
   word, score line, streak line, Rematch · Done · Add friend (random). */

import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { netError } from '../../lib/net';
import { weeklyStreak } from '../friends/Friends';
import { Button } from '../../ui/Button';
import { Flame } from '../../ui/icons/Icon';
import './Match.css';

export function ResultOverlay({
  result,
  mePlayer,
  meId,
  gameTitle,
  peerName,
  isFriend,
  sessionScore,
  onRematch,
  onDone,
}: {
  result: { winner: string | null; scores?: number[] };
  mePlayer: 'p1' | 'p2';
  meId: string;
  gameTitle: string;
  peerName: string;
  isFriend: boolean;
  sessionScore: [number, number];
  onRematch: () => void;
  onDone: () => void;
}) {
  const me = myId();
  const iWon = result.winner === meId;
  const draw = result.winner === 'draw' || result.winner === null;

  /* weekly friend streak line (§11.3 flavour 2) */
  const streakQ = useQuery({
    queryKey: ['result-streak', meId],
    enabled: isFriend && !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select('ended_at')
        .eq('mode', 'friend')
        .eq('status', 'finished')
        .order('ended_at', { ascending: false })
        .limit(60);
      if (error) {
        netError(error, 'load streak');
        return null;
      }
      const days = (data ?? [])
        .map((r) => (r as { ended_at: string | null }).ended_at?.slice(0, 10))
        .filter(Boolean) as string[];
      return weeklyStreak(days);
    },
  });

  const word = draw ? 'Draw' : iWon ? 'You win' : `${peerName} wins`;

  return (
    <div className="r-overlay" role="alertdialog" aria-label="Match result">
      <h1 className="r-word">{word}</h1>
      <p className="r-game">{gameTitle}</p>
      {result.scores && result.scores.length === 2 ? (
        <p className="r-score num">
          {result.scores[0]} — {result.scores[1]}
        </p>
      ) : null}
      <p className="r-session num">
        tonight {sessionScore[0]}–{sessionScore[1]}
      </p>
      {streakQ.data && streakQ.data.weeks >= 2 ? (
        <p className="r-streak">
          <Flame tier={2} size={16} /> {streakQ.data.note}
        </p>
      ) : null}
      <div className="r-act">
        {isFriend ? (
          <Button variant="primary" onClick={() => void onRematch()}>
            Rematch
          </Button>
        ) : null}
        <Button onClick={onDone}>Done</Button>
      </div>
      <p className="r-hint">R for rematch</p>
      {void mePlayer}
    </div>
  );
}
