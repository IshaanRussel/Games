import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const missingEnv = !url || !anon;

export const supabase: SupabaseClient = createClient(
  url ?? 'https://missing.supabase.co',
  anon ?? 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true } }
);
