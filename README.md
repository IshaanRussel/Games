# Y/N

![Y/N logo](logo.png)

**Y/N** is a small, fast, two-player arcade that runs entirely in the browser.
Play with a friend, get matched with a stranger, or take on the bot — every
game works on a phone with one thumb.

Play it live: **https://ishaanrussel.github.io/Games/**

---

## The games

| Game | Mode | The gist |
| --- | --- | --- |
| Tic Tac Toe | solo · friend · random | Three in a row, you know this one. |
| Four in a Row | solo · friend · random | Drop discs, line up four first. |
| Dots & Boxes | solo · friend · random | Claim edges, complete boxes. |
| Codebreaker | solo · friend | Crack the 4-digit code first (bulls & cows). |
| Reversi | solo · friend · random | Flip lines, own the board. |
| Memory Match | solo · friend · random | Flip, remember, clear first. |
| Five | solo · friend · random | Same secret word, six guesses — a Wordle duel. |
| Brick Buster | solo · friend · random | Bounce, bust, don't drop. |
| Draw & Guess | friend only | Sketch it, they name it. |
| Reaction Duel | solo · friend · random | Five flashes, fastest thumb. |
| Snake | solo · friend · random | Eat, grow, don't bite — edges wrap. |
| Sliding Puzzle | solo · friend · random | Order the tiles, fast. |
| Flappy Duel | solo · friend · random | Same pipes, stay up. |
| 2048 Race | solo · friend · random | Slide, merge, out-score. |
| Space Shooter | solo · friend · random | Waves down, ship up. |

Every game is deterministic from a shared seed, so both players in a duel
face the exact same board — fair by construction. Turn games get a bot
(solo) and a per-move clock; race games run a synced 60-second run and
compare scores. Three games ship Easy / Normal / Hard difficulty.

Beyond the games: profiles and daily activity streaks, weekly friend
streaks, presence (who's online), DMs plus a General chat room, and a
random-matchmaking queue.

## How it's built

- **React 18 + TypeScript + Vite** — HashRouter so GitHub Pages can serve
  every route; every screen and game is lazy-loaded (the first paint ships
  zero game code).
- **Supabase** — Postgres with row-level security on every table,
  `SECURITY DEFINER` RPCs for every write, realtime subscriptions for
  chat, friendships, presence and matches.
- **Tailwind CSS + hand-rolled skins** — each game restyles the whole
  page with its own palette, fonts, motion and texture.
- **Pure game cores** — every game's rules live in a dependency-free
  `core.ts` with a `bot.ts` and a rendering `ui.tsx`, covered by a
  203-test vitest battery (pure rules, bots, streak math, and a
  contrast check for every skin).

```
src/
  games/<game>/    core.ts (pure rules) · bot.ts · ui.tsx · <game>.css
  games/core/      registry, race runtime, referee, skins, rng
  features/        auth · play · match · friends · chat · profile · shell
  lib/             supabase · realtime · clock sync · sound · session
  styles/          tokens, base, per-game skins
supabase/
  migrations/      0001–0012 SQL, run in order on a fresh project
  tests/           RLS policy tests
public/
  words/           Five's answer + guess word lists
```

## Running it locally

```bash
npm install
```

Create a `.env` (see `.env.example`):

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Then:

```bash
npm run dev        # local dev server
npm run build      # production build (emits dist/)
npm run preview    # serve the production build
npm test           # vitest battery
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
```

### Setting up the database

Create a Supabase project and run the SQL files in
`supabase/migrations/` **in order** in the SQL editor. Everything after
`0008` is idempotent — safe to re-run:

- `0001`–`0008` — tables, RLS policies, RPCs, triggers
- `0009` — grants for the `authenticated` role (the 42501 fix)
- `0010` — `send_friend_request` ambiguity fix (the add-friend fix)
- `0011` — the General chat room + chat list RPC
- `0012` — outgoing friend requests ("Requested" state + cancel)

`supabase/tests/rls.test.ts` documents the expected RLS behaviour.

## Deploying

The site is a static bundle — `npm run build` and host `dist/`. It
currently lives on GitHub Pages under `/Games/` (set in `vite.config.ts`
→ `base`); the bundle, the favicon and the word lists all resolve
against that base.

## Notes

- Accessibility: every board has an off-screen DOM mirror narrating
  state, hit zones are ≥ 44px, focus is visible, and all motion respects
  `prefers-reduced-motion` — no game ever flashes.
- The clock is synced against the server so race starts and deadlines
  line up across players; runs pause when the tab is hidden.
- `logo.png` is the transparent gamepad mark also used as the favicon.

---

Multiplayer games website (made with [GLM](https://chat.z.ai)).
