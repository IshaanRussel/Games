/* MatchChat — bottom sheet (mobile) / 320px right panel (desktop).
   Quick phrases only (§11.2): gg · nice · oops · hurry. No free text
   with strangers. The sheet is per-match, tagged with the match id. */

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { myId } from '../../lib/session';
import { IconButton } from '../../ui/IconButton';
import { play as sfx } from '../../lib/sound';
import './Match.css';

const PHRASES = ['gg', 'nice', 'oops', 'hurry'] as const;

interface QuickLine {
  id: number;
  by: string;
  text: string;
  at: number;
}

export function MatchChat({
  matchId,
  onClose,
  channel,
}: {
  matchId: string;
  onClose: () => void;
  channel: ReturnType<typeof supabase.channel> | null;
}) {
  const me = myId();
  const [lines, setLines] = useState<QuickLine[]>([]);
  const seq = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollTo(0, 1e6), 50);
    return () => clearTimeout(t);
  }, [lines.length]);

  /* Quick phrases are fire-and-forget broadcasts on the shared match
     channel — no DB rows, nothing to moderate. The channel is owned by
     MatchScreen (one channel per match), so subscribe here only
     registers our listener; no removeChannel in this component. */
  useEffect(() => {
    if (!channel) return;
    const off = channel.on('broadcast', { event: 'chat' }, ({ payload }) => {
      const p = payload as { text?: string; by?: string };
      if (typeof p.text !== 'string' || !PHRASES.includes(p.text as never)) return;
      if (p.by === me) return;
      setLines((ls) => [
        ...ls,
        { id: seq.current++, by: p.by ?? '?', text: p.text!, at: Date.now() },
      ]);
      sfx('notify');
    });
    return () => {
      void off;
    };
  }, [channel, me]);

  const send = (text: string) => {
    if (!me || !channel) return;
    setLines((ls) => [
      ...ls,
      { id: seq.current++, by: me, text, at: Date.now() },
    ]);
    void channel.send({
      type: 'broadcast',
      event: 'chat',
      payload: { text, by: me },
    });
    sfx('tap');
  };

  void matchId;

  return (
    <div className="mc-mask" onClick={onClose}>
      <div
        className="mc-panel"
        role="dialog"
        aria-label="Match chat"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="mc-head">
          <span>Chat</span>
          <IconButton icon="x" label="Close" onClick={onClose} size={36} />
        </header>
        <div className="mc-list" ref={listRef}>
          {lines.length === 0 ? (
            <p className="mc-empty">Quick phrases only.</p>
          ) : (
            lines.map((l) => (
              <p
                key={l.id}
                className={`mc-line${l.by === me ? ' mine' : ''}`}
              >
                <span className="mc-who">
                  {l.by === me ? 'you' : 'them'}
                </span>
                {l.text}
              </p>
            ))
          )}
        </div>
        <div className="mc-keys">
          {PHRASES.map((p) => (
            <button
              key={p}
              type="button"
              className="mc-phrase"
              onClick={() => send(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
