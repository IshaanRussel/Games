/* ui.tsx — Codebreaker terminal. "Spy Terminal": guess log renders like
   terminal output, blink cursor, hidden keypad. Two phases:
   1. SET: each player picks their own 4-digit secret (never shown to
      the opponent; travels as SHA-256 commit at match layer).
   2. GUESS: alternating guesses with bulls/cows feedback. */

import { useEffect, useRef, useState } from 'react';
import {
  isValidCode, type CbState, type Code, type Guess,
} from './core';
import { cbBot } from './bot';
import { sha256Hex, seedFromString } from '../core/rng';
import { play, buzz } from '../../lib/sound';
import './cb.css';

export interface CbBoardProps {
  state: CbState;
  myTurn: boolean;
  me: 'p1' | 'p2';
  onMove: (g: Guess) => void;
  lastAction?: Guess | null;
  phase: 'set' | 'guess';
  mySecret: Code | null;
  onSecret: (c: Code, commit: string) => void;
  opponentCommit: string | null;
}

const KEYS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export function CbBoard({
  state, myTurn, me, onMove, lastAction, phase, mySecret, onSecret, opponentCommit,
}: CbBoardProps) {
  const [entry, setEntry] = useState<number[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [state.guesses.length]);

  const canSubmit =
    entry.length === 4 && new Set(entry).size === 4;

  const press = (d: number) => {
    if (entry.length >= 4) return;
    if (entry.includes(d)) return; // no repeats
    setEntry([...entry, d]);
    play('tap');
    buzz(8);
  };

  const back = () => {
    setEntry(entry.slice(0, -1));
    play('tap');
  };

  const clear = () => setEntry([]);

  const submitSecret = async () => {
    if (!canSubmit) return;
    const code = [...entry] as Code;
    const salt = (seedFromString(code.join('') + String(me)) % 100000).toString().padStart(5, '0');
    const commit = await sha256Hex(code.join('') + ':' + salt);
    onSecret(code, commit);
    setEntry([]);
    play('place');
    buzz([10, 30, 10]);
  };

  const submitGuess = () => {
    if (!canSubmit || !myTurn) return;
    onMove({ code: [...entry] as Code });
    setEntry([]);
    play('place');
    buzz(14);
  };

  const my = state.guesses.filter((g) => g.by === me);
  const theirs = state.guesses.filter((g) => g.by !== me);

  return (
    <div className="cb-term" aria-label="Codebreaker terminal">
      <div className="cb-head num">
        <span>ROUND {Math.min(state.round, 10)}/10</span>
        <span className="cb-commit" title="Commit">
          {opponentCommit
            ? `commit ${opponentCommit.slice(0, 10)}…`
            : 'awaiting commit'}
        </span>
      </div>

      <div className="cb-log" ref={logRef}>
        {phase === 'set' && (
          <p className="cb-line sys">
            {mySecret
              ? '> secret committed. waiting for opponent…'
              : '> set your 4-digit secret. no repeats.'}
          </p>
        )}
        {phase === 'set' && mySecret ? (
          <p className="cb-line sys">{'>'} your secret: {mySecret.join(' ')}</p>
        ) : null}

        {phase === 'guess' && (
          <>
            {state.guesses.map((g, i) => {
              const mine = g.by === me;
              return (
                <p
                  key={i}
                  className={`cb-line${mine ? ' me' : ''}${g.bulls === 4 ? ' solved' : ''}${
                    (lastAction as Guess | null)?.code === g.code && i === state.guesses.length - 1 ? ' just' : ''
                  }`}
                >
                  <span className="cb-who">{mine ? 'you' : 'them'}</span>
                  <span className="cb-code num">{g.code.join('')}</span>
                  <span
                    className="cb-res num"
                    aria-label={`${g.bulls} exact, ${g.cows} right digit wrong place`}
                  >
                    {/* wordle-style pegs: one dot per bull/cow, countable
                        at a glance; a dash when a guess landed nothing */}
                    {g.bulls + g.cows > 0 ? (
                      <>
                        <span className="peg-b">{'●'.repeat(g.bulls)}</span>
                        <span className="peg-c">{'○'.repeat(g.cows)}</span>
                      </>
                    ) : (
                      <span className="peg-none">—</span>
                    )}
                  </span>
                </p>
              );
            })}
            {state.solvedBy === null && my.length === theirs.length && myTurn && (
              <p className="cb-line cursor">
                <span className="cb-code num">{entry.join('')}</span>
                <span className="cb-blink" aria-hidden="true">▌</span>
              </p>
            )}
          </>
        )}
      </div>

      {/* hidden keypad */}
      <div className="cb-pad">
        {entry.map((d, i) => (
          <span key={i} className="cb-slot num" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: 4 - entry.length }, (_, i) => (
          <span key={`e${i}`} className="cb-slot empty" aria-hidden="true" />
        ))}
      </div>

      <div className="cb-keys">
        {KEYS.map((d) => (
          <button
            key={d}
            type="button"
            className="cb-key num"
            disabled={entry.includes(d) || entry.length >= 4}
            onClick={() => press(d)}
            aria-label={`Digit ${d}`}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="cb-key util"
          onClick={back}
          disabled={entry.length === 0}
          aria-label="Delete last digit"
        >
          ←
        </button>
        <button
          type="button"
          className="cb-key util"
          onClick={clear}
          disabled={entry.length === 0}
          aria-label="Clear entry"
        >
          C
        </button>
      </div>

      {phase === 'set' ? (
        <button
          type="button"
          className="cb-go"
          disabled={!canSubmit || !!mySecret}
          onClick={() => void submitSecret()}
        >
          Commit secret
        </button>
      ) : (
        <button
          type="button"
          className="cb-go"
          disabled={!canSubmit || !myTurn}
          onClick={submitGuess}
        >
          Send guess
        </button>
      )}
    </div>
  );
}

export default function CbGame(props: CbBoardProps) {
  return <CbBoard {...props} />;
}

export { cbBot, isValidCode, sha256Hex };
