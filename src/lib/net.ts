/* Shared net helpers: the dry error register (§2). No zod here — the
   schemas live in broadcast.ts so eager screens (Play) don't drag the
   library into the initial bundle. */
import { pushToast } from '../ui/Toast';

/* Errors say what broke and what to do. Buttons stay verbs. */
export function netError(e: unknown, doing: string) {
  console.error(`${doing}:`, e);
  return pushToast(`That didn't work. Try again.`);
}
