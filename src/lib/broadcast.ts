/* Realtime boundary schemas (§9.9). Zod lives here; only the modules
   that actually validate broadcast payloads import this file. */
import { z } from 'zod';

export const ChatBroadcast = z.object({
  t: z.literal('chat'),
  id: z.number(),
  body: z.string().min(1).max(500),
  at: z.number(),
});

export type ChatBroadcast = z.infer<typeof ChatBroadcast>;

export function parseBroadcast<T extends z.ZodTypeAny>(
  schema: T,
  raw: unknown
): z.infer<T> | null {
  const r = schema.safeParse(raw);
  return r.success ? r.data : null; // drop invalid silently
}
