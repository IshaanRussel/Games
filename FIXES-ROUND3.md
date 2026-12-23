# Y/N — Fixes, Round 3 (2026-12-24, evening)

Everything below is inside **yn-fixes-round3.zip** (full project tree — unzip
it over your repo and push). Nothing was pushed by me.

Verified before packaging: `tsc --noEmit` clean · **208 vitest tests pass**
(no regressions; the battery grew with 5 new hard-mode tests) ·
`npm run build` green · every fix below was exercised in a real browser
(iPhone-sized viewport, touch) against the local dev server with a mock
Supabase, including screenshots of each.

---

## 1. Friends: Messaging ("Thread missing") and Challenges ("Games arrive in Phase 2")

Both were real, and both are now real systems:

**Messaging.** The "Message" button navigated straight to
`/chat/dm:<a>:<b>` — but nothing ever created that thread row, and the
`find_or_create_dm` RPC only inserted the `threads` row, never the
`thread_members` rows — so the read policies, `send_message`, `mark_read`
and the chat list all found nothing → "Thread missing". Now:

- `find_or_create_dm` (rewritten in **0013_dm_challenges.sql**) creates
  the thread **and both member rows**, idempotently, and refuses blocked
  pairs (a block can no longer be resurrected by opening the DM).
- Every entry point that opens a DM — friend page Message, the friends
  list Message, and the online-friends rail Chat — calls the RPC first
  and only then routes.
- Verified live: DM opens, message sends, bubble renders on both sides.

**Challenges.** The machinery existed (`create_match` → invite card →
Y/N accept → match screen) but `create_match` only accepted the four
original turn games, and the friend page never called it. Now:

- `create_match` (rewritten in **0013**) accepts **all 15 games** —
  turn games and race games alike — and creates the DM thread before
  posting the invite card, so the invite is actually readable.
- The friend page's **Challenge button opens a game picker** (all games,
  with race/turns tags) → creates the match → you land on the match
  waiting screen while your friend gets the Y/N screen; the invite card
  lands in your DM. Rematch also works for every game now.
- Verified live: picker lists all 15, Snake challenge → waiting screen.

**Run this SQL** (see the SQL section at the bottom): 0013. Until you run
it, Message/Challenge fail gracefully (the app still works, they show an
error toast instead of "Thread missing").

---

## 2. Snake — the wrap "band" glitch + mobile sizing

**The band.** You described a band of the snake's body visible across the
entire row/column until it finished passing the border. Exactly right, and
I found the line: when the head wrapped (19→0), the head point jumped to
the opposite edge the instant it crossed, while the neck kept gliding out
the exit edge — and the polyline connecting them drew a stroke straight
across the whole board every wrap. The renderer now chain-unwraps the
whole body into ONE continuous coordinate space first (the head is
re-expressed relative to the neck, every following cell relative to the
one before it), then interpolates. Verified visually: the head now glides
out the right edge while simultaneously gliding in the left, same row, no
band, no artifacts — checked frame-by-frame with the vision model.

**Mobile sizing — the arrows were literally useless, and here's the
real culprit:** the app's fixed bottom nav bar sat ON TOP of the D-pad —
the pad rendered underneath it and the bottom row of arrows was covered.
The shell now hides all app chrome (top bar + bottom nav) on game screens
(/solo, /match, /play) — games are full-screen with their own back
buttons (this was the original design intent anyway) — and the board
height is budgeted so board + HUD + D-pad + footer all fit one screen.
Verified live: pad bottom at 752px of an 844px viewport, nothing covered.
Space Shooter got the same treatment (same pad, same overlap).

---

## 3. Brick Buster — the stuck ball (still not fixed last time — for real now)

I verified the deployed production bundle byte-by-byte: the last fix WAS
live and the tap logic WAS correct in Chromium — yet your screenshots
showed a stranded ball, so some device path (iOS pointer events) still
wasn't reaching the handler. Rather than guess at one more "maybe", the
launch now works through **three independent paths**:

1. the canvas tap (as before),
2. **native touchstart/mousedown fallback listeners** on the canvas
   (queue the launch tap even if React pointer events never arrive),
3. a **visible Launch pill button** under the canvas whenever the ball
   waits on the paddle — a real DOM button, impossible to strand.

Also: Space **or Enter** launch on desktop, and the canvas sizing now
accounts for the launch pill + the (now hidden) nav so the pill is always
on-screen. Verified live: ball drops → pill appears → pill tap launches.

Bonus fixes in the same file: the race-host canvas ref returned a cleanup
function that React 18 silently ignores (console warning + leaked
ResizeObserver per game) — the observer is now tracked in a ref and
disconnected properly.

---

## 4. Five (Wordle) — modes, keyboard, answer reveal, more words

- **Normal / Hard modes** (picker under the HUD, choice remembered on the
  device). **Hard = the classic rule**: a green letter must stay in its
  spot and an amber letter must appear in every later guess — with a
  human reason shown on violation ("S must stay in spot 3"). **Normal**
  takes any valid word regardless of revealed hints.
- **Keyboard graying**: letters known to be absent now render dimmed
  (still tappable — Normal mode lets you use them).
- **Answer reveal popup**: win or lose, a popup tells you the actual
  word ("Out of guesses / the word was XXXXX", or "Solved · in N · Xs").
  It sits above the run-over card; OK hands over to it.
- **More words**: the answer pool grew from 3635 to **3688** (the NYT's
  hand-curated 2309-answer list was cross-checked against ours — almost
  everything was already there, the genuinely-new words were appended,
  existing indices untouched so old seeds still map to the same words).
  The word lists now also **cache in localStorage** — repeat plays skip
  the ~120 KB of fetches entirely.
- 5 new vitest tests cover the hard-mode rules.

---

## 5. Four in a Row — difficulty modes

Solo now has Easy / Normal / Hard (same selector as tic-tac-toe and
Reversi, remembered per device): **Easy** mostly drifts (takes a win only
half the time), **Normal** takes wins and blocks immediate threats but
never searches, **Hard** is the existing depth-4 minimax. Picker note
explains each.

## 6. Reversi — an explainer, on the board

A "?" in the HUD opens "How Reversi works": the sandwich rule in plain
words, why ONE move can flip what looks like whole rows (a placement
flips every sandwich at once, in all eight directions — this is the
"their rows turn into mine all of a sudden" confusion), what the dots
mean, and the end condition. Plus an animated demo row you can replay
("place here — the three pale discs are sandwiched" → watch the flip).

## 7. Whole-site optimization pass

Measured first (bundle audit), then changed what actually mattered:

- **Friends list N+1 + wrong streaks**: the list did one matches query
  PER friend, serially, and computed every friend's streak from ALL your
  matches — so every row showed the same number. Now: one query, streaks
  derived per-pair client-side. Correct **and** fast.
- **App chrome off game screens** (above) — this was also a performance
  win: no nav re-renders during play.
- **content-visibility: auto** on the game grid and friends rows —
  offscreen cards skip rendering while scrolling.
- **Dialog scrolling fixed** (challenge picker, reversi explainer): tall
  dialogs now scroll inside the body instead of clipping off-screen.
- Word-list localStorage cache (above), mobile meta polish (theme-color,
  iOS web-app + status-bar metas, `format-detection` off so iOS stops
  auto-linking numbers/dates in chat), and the leaked ResizeObserver fix.
- Audited and deliberately NOT changed: the initial JS is ~132 KB gzipped
  (index + react + supabase chunks; zod is already off the first paint),
  all games are lazy chunks, fonts load async with the print/swap trick.
  The remaining big rock is supabase-js itself (60 KB gz) — only fixable
  by swapping the client, not worth the risk now.

---

## RUN THIS SQL (Supabase SQL editor, once)

**0013_dm_challenges.sql** — `supabase/migrations/0013_dm_challenges.sql`.
Rewrites `find_or_create_dm` (creates thread + members, blocks blocked
pairs) and `create_match` (all 15 games; creates the DM before the invite
card lands). Everything degrades gracefully until you run it — Message
and Challenge show an error toast instead of a silent dead end. If you
haven't run 0009 yet, run it first.

## The zip

Same layout as before: full project tree (no `dist/`, no `node_modules/`,
no `.env.local`). Unzip over your repo, commit, push. **logo.png** stays
in the repo root and `public/` as before — no new assets this round.
