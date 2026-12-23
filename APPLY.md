# Y/N Games — Update Bundle (Chat + Fonts/Motion + 5 New Games)

**What this is:** a full, tested snapshot of the repo after this round of changes. The fastest way to apply it: delete your current repo contents (or copy over them) with this bundle, push, then run the 3 SQL files below in the Supabase SQL editor. Everything else (code) deploys via your normal GitHub Pages workflow.

## What's inside (changed/new vs your current GitHub repo)

### A. Chat system
- **Chat tab** in the left rail / bottom nav (`src/features/shell/AppLayout.tsx`).
- `/chat` home: General (group chat, everyone signed in) + your DMs, previews + unread counts (`src/features/chat/ChatHome.tsx`, `Chat.css`).
- `/chat/general` full group-chat page; DM threads unchanged but now show sender names in group rooms (`src/features/chat/Thread.tsx`, `Thread.css`).
- **In-game chat popup**: the Chat button in match + solo screens opens a slide-in dock (chat list + live mini General view; DMs open the thread) — `src/features/chat/GameChatDock.tsx`.
- SQL: `supabase/migrations/0011_general_chat.sql` (run it — see below).

### B. Fonts + animations
- Google Fonts CDN links in `index.html` (CSP updated to allow fonts.googleapis.com / fonts.gstatic.com).
- One unique display font per game (15 skins): `src/styles/fonts.css` per-skin font stacks.
- Motion layer: `src/styles/motion.css` — per-skin hover/press personalities (bouncy bubblegum, typewriter stamp, clay squish, sketchbook wiggle, dot-matrix hop, etc.) + `.mo-*` utility classes; all disabled under `prefers-reduced-motion`.
- New skins CSS: `src/styles/skins/phase4.css` (the 5 new games' skins).
- `src/main.tsx` imports the new css layers.

### C. Five new games
All have core + UI + CSS + passing unit tests:
1. **Reversi** — `src/games/reversi/` (turn engine; Aquarium skin; glass discs, 180° flip animation, caustics; Easy/Normal/Hard bot: random / greedy+corner weights / 2-ply minimax).
2. **Memory Match** — `src/games/memory-match/` (race engine; Polaroid Album skin; 4×4 seeded grid, develop-on-match fade, mismatch freeze-view; D-pad-free pure taps).
3. **Five (Wordle duel)** — `src/games/five/` (race engine; Typewriter skin; real word lists: 3,635 answers + 11,207 valid guesses built from SCOWL, lazy-loaded; typewriter-palette feedback, no green/yellow).
   - Word data: `public/words/five-answers.txt`, `public/words/five-guesses.txt` (fetch at runtime).
4. **Brick Buster** — `src/games/brick-buster/` (race engine; Clay skin; canvas; paddle-angle physics, 3 lives, combo scoring, thumbprint bricks, paddle squish spring).
5. **Draw & Guess** — `src/games/draw-guess/` (turn engine; Sketchbook skin; friend-only `supportsRandom:false`; 3 rounds, 3 seeded word options, stroke payload over the engine, masked word for guesser, pencil-colour rack).
- Registry entries in `src/games/core/registry.ts`; icons in `src/ui/icons/GameIcon.tsx`; race bots in `src/games/racebots.ts`; match wiring in `src/features/match/MatchScreen.tsx`, `src/games/core/RaceRun.tsx`; solo + difficulty in `src/features/match/SoloScreen.tsx` (reversi difficulty included).

### Also in this bundle (from the earlier round, kept intact)
- The game-fix bundle: snake wrap+D-pad+smooth model, space-shooter redo, flappy rework (armed start + per-pipe gaps), 2048 stable grid + animations, four-in-a-row gravity drop, codebreaker hints + wait, TTT/slide difficulties, signup auto-auth + self-heal, ErrorBoundary, online-friends rail popup.
- SQL fixes from the earlier round: `0009_grants.sql`, `0010_send_friend_fix.sql`.

## SQL to run (Supabase dashboard → SQL editor, one at a time)

1. `supabase/migrations/0009_grants.sql` — **the big one**: grants SELECT/INSERT/UPDATE/DELETE on all tables to `authenticated`. Without it, profiles/matches/messages all 403 (your console errors). If you already ran 0009/0010, skip them.
2. `supabase/migrations/0010_send_friend_fix.sql` — fixes the `column reference "username" is ambiguous` 42702 in send_friend_request (Add-friend bug).
3. `supabase/migrations/0011_general_chat.sql` — creates the General chat room + widens threads.kind + `my_threads()` RPC for the chat list.

Each is idempotent — safe to run twice.

## How to apply

```bash
# in your local clone of IshaanRussel/Games
# 1. replace repo contents with this bundle (keep .git!)
rm -rf src public supabase index.html package.json package-lock.json vite.config.ts vitest.config.ts tsconfig.json tailwind.config.js eslint.config.js
cp -r /path/to/yn-games-update/* .
git add -A
git commit -m "Chat system, fonts+motion, 5 new games (reversi, memory, five, brick, draw&guess)"
git push
```
Then run the 3 SQL files above in Supabase. The GitHub Action deploys automatically (lint/typecheck/test/build all pass — 202 tests green, was 157).

## Verified
- `npm run lint`, `typecheck`, `test` (202 pass), `build` — all green.
- Browser smoke test against a mock Supabase: Chat tab + /chat + /chat/general render; all 5 new games appear on the Play grid; Reversi solo + Easy/Normal/Hard selector works; Memory/Five/Brick solo screens mount with no errors; chat dock opens from solo screen.

## Known notes
- The in-game dock opens DM threads as a full page (the game screen unmounts for race games — same as before).
- One transient console warning exists during route transitions in the race-host canvas teardown (page recovers; not the black-screen bug — the ErrorBoundary catches render errors now).
- `memory-match` uses taps with the card index on the shared input `press` slot — works through the standard host.
- Draw & Guess is friend-only by design (v1).
