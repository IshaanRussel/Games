/* Component-level checks with jsdom: the TTT board plays a full game
   through real click events, shows the win glow, and blocks out of
   turn. No backend needed. */
import { describe, expect, it, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { TttBoard } from './ui';
import { ttt, type TttState } from './core';

afterEach(cleanup);

describe('TttBoard', () => {
  it('plays a full game via clicks: p1 wins, win glow appears', () => {
    // Simulate both sides through the board: the board only lets the
    // current mover click (myTurn prop), so alternate it like a real
    // match screen would.
    let s: TttState = ttt.init(7, {});
    const moves: number[] = [0, 4, 1, 5, 2]; // p1: 0,1,2 wins; p2: 4,5
    let i = 0;

    const mount = () => {
      const { unmount } = render(
        <TttBoard
          state={s}
          myTurn={ttt.turnOf(s) === 'p1'}
          me="p1"
          onMove={(m) => {
            s = ttt.apply(s, m, ttt.turnOf(s));
          }}
        />
      );
      return unmount;
    };

    let unmount = mount();
    while (!ttt.status(s).over && i < moves.length) {
      const cell = moves[i]!;
      fireEvent.click(screen.getByRole('gridcell', { name: `Cell ${cell + 1}` }));
      unmount();
      i += 1;
      if (!ttt.status(s).over) {
        // apply the opponent's move directly (bot path is unit-tested
        // elsewhere); here we only exercise the human click path.
        const reply = moves[i]!;
        s = ttt.apply(s, { cell: reply }, ttt.turnOf(s));
        i += 1;
      }
      unmount = mount();
    }

    const st = ttt.status(s);
    expect(st.over).toBe(true);
    expect(st.winner).toBe('p1');
    expect(document.querySelector('.ttt-cell.wincell')).toBeTruthy();
    unmount();
  });

  it('cells are disabled when it is not your turn', () => {
    const s = ttt.init(3, {});
    render(<TttBoard state={s} myTurn={false} me="p1" onMove={() => {}} />);
    const btn = screen.getByRole('gridcell', { name: 'Cell 5' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });
});
