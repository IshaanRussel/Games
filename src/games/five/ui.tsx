/* ui.tsx — Five · "Typewriter". Paper, ribbon ink, stamped keys.
   Feedback is typewriter-native: exact keys punch through to a darker
   paper layer, present keys leave a ribbon smudge, absent keys stay
   pale. On submit the whole row stamps down and the carriage slides.
   The word lists lazy-load from /words/five-*.txt on first run.
   Like 2048, the sim lives in a ref (no race host loop) — typed
   input is turn-based, not 60 Hz — and onFinish fires manually. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { five, typeLetter, backspace, submitGuess, type FiveSim } from './core';
import { play as sfx, buzz } from '../../lib/sound';
import './five.css';

const ROWS = 6;
const LEN = 5;

const KEYS: string[][] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

interface WordLists {
  answers: string[];
  guesses: Set<string>;
}

let listsCache: WordLists | null = null;
/* word lists live in /public, but the site is served from a sub-path
   (GitHub Pages: /Games/), so the URL must include the deploy base —
   a leading '/words/…' 404s there and Enter silently did nothing. */
function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.replace(/\/?$/, '/')}${path}`;
}
async function loadLists(): Promise<WordLists> {
  if (listsCache) return listsCache;
  const [a, g] = await Promise.all([
    fetch(assetUrl('words/five-answers.txt')).then((r) => {
      if (!r.ok) throw new Error(`answers list ${r.status}`);
      return r.text();
    }),
    fetch(assetUrl('words/five-guesses.txt')).then((r) => {
      if (!r.ok) throw new Error(`guesses list ${r.status}`);
      return r.text();
    }),
  ]);
  listsCache = {
    answers: a.split('\n').map((w) => w.trim()).filter(Boolean),
    guesses: new Set(g.split('\n').map((w) => w.trim()).filter(Boolean)),
  };
  if (listsCache.answers.length === 0) {
    throw new Error('empty answers list');
  }
  return listsCache;
}

export default function FiveGame({
  seed,
  startAt,
  onFinish,
}: {
  seed: number;
  startAt?: number;
  onFinish?: (score: number, ticks: number, durationMs: number) => void;
}) {
  void startAt;
  const simRef = useRef<FiveSim>(five.init(seed));
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const [draft, setDraft] = useState('');
  const doneRef = useRef(false);
  const startedAt = useRef(Date.now());
  const [lists, setLists] = useState<WordLists | null>(null);
  const [listErr, setListErr] = useState(false);

  useEffect(() => {
    simRef.current = five.init(seed);
    setDraft('');
    doneRef.current = false;
    startedAt.current = Date.now();
    rerender();
  }, [seed]);

  useEffect(() => {
    let alive = true;
    loadLists()
      .then((l) => {
        if (alive) setLists(l);
      })
      .catch(() => {
        /* surfaced, never silent: Enter would look dead again */
        if (alive) setListErr(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const sim = simRef.current;
  const answer = useMemo(() => {
    if (!lists) return null;
    return lists.answers[sim.answerIdx % lists.answers.length] ?? null;
  }, [lists, sim.answerIdx]);

  const lastRows = useRef(0);
  useEffect(() => {
    if (sim.guesses.length > lastRows.current) {
      lastRows.current = sim.guesses.length;
      sfx('place');
      buzz(8);
    }
    if (sim.solved && !doneRef.current && sim.guesses.length > 0) {
      sfx('win');
      buzz([30, 60, 30]);
    }
  }, [sim.guesses.length, sim.solved]);

  /* manual finish: solved or 6 rows spent */
  const maybeFinish = (s: FiveSim) => {
    if (!s.dead || doneRef.current || !onFinish) return;
    doneRef.current = true;
    const ticks = s.guesses.length * 60;
    onFinish(
      s.solved ? 7 - s.guesses.length : 0,
      ticks,
      Date.now() - startedAt.current
    );
  };

  const typeCh = (ch: string) => {
    const s = simRef.current;
    if (s.dead || draft.length >= LEN) return;
    setDraft(draft + ch);
    sfx('tap');
  };

  const back = () => {
    setDraft((d) => d.slice(0, -1));
    sfx('tap');
  };

  const submit = () => {
    const s = simRef.current;
    if (s.dead || !answer) return;
    const word = draft.toLowerCase();
    if (word.length !== LEN) {
      sfx('error');
      buzz(30);
      return;
    }
    if (lists && !lists.guesses.has(word)) {
      sfx('error');
      buzz(30);
      return;
    }
    const next = submitGuess(s, answer, word);
    simRef.current = next;
    setDraft('');
    rerender();
    maybeFinish(next);
  };

  /* physical keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        back();
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        typeCh(e.key.toLowerCase());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, answer, lists, sim.dead]);

  const rows: React.ReactNode[] = [];
  for (let r = 0; r < ROWS; r++) {
    const g = sim.guesses[r];
    const word = g ? g.word : r === sim.guesses.length ? draft : '';
    const marks = g ? g.marks : null;
    const cells: React.ReactNode[] = [];
    for (let i = 0; i < LEN; i++) {
      const ch = word[i] ?? '';
      const m = marks ? marks[i]! : 0;
      cells.push(
        <span key={i} className={`five-cell${ch ? ' has' : ''} m${m}`}>
          {ch}
        </span>
      );
    }
    rows.push(
      <div key={r} className={`five-row${g ? ' done' : ''}`}>
        {cells}
      </div>
    );
  }

  return (
    <div className="five-wrap">
      <div className="five-hud">
        <span className="five-stat">
          guess <b className="num">{sim.guesses.length}/6</b>
        </span>
        <span className="five-note">
          {listErr
            ? 'word list failed to load — reload the page'
            : !lists
              ? 'loading words…'
              : sim.dead
                ? sim.solved
                  ? 'solved!'
                  : `it was ${answer ?? '—'}`
                : 'stamp a five-letter word'}
        </span>
      </div>
      <div className="five-board" role="grid" aria-label="Five board">
        {rows}
      </div>
      <div className="five-keys" role="group" aria-label="Keyboard">
        {KEYS.map((row, i) => (
          <div key={i} className="five-keyrow">
            {i === 2 && (
              <button type="button" className="five-key wide" onClick={back}>
                ⌫
              </button>
            )}
            {row.map((k) => {
              const m = sim.letters[k] ?? 0;
              return (
                <button
                  key={k}
                  type="button"
                  className={`five-key m${m}`}
                  onClick={() => typeCh(k)}
                >
                  {k}
                </button>
              );
            })}
            {i === 2 && (
              <button type="button" className="five-key wide go" onClick={submit}>
                ⏎
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
