/* Session types + myId(). The live store is features/auth/useSessionStore;
   this module must stay dependency-light (eager chain). */

import { sessionStore } from '../features/auth/useSessionStore';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_id: number;
  avatar_color: number;
  timezone: string;
  settings: { sound: boolean; haptics: boolean; motion: string; theme: string };
  last_seen_at: string;
}

export const myId = () => sessionStore.getState().session?.user.id ?? null;
