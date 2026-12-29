import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const allowedEmail = ((import.meta.env.VITE_ALLOWED_EMAIL as string | undefined) ?? '')
  .trim()
  .toLowerCase();

const DEFAULT_VLT_URL = 'https://vlt-os.vercel.app/';

export const vltUrl =
  ((import.meta.env.VITE_VLT_URL as string | undefined) ?? '').trim() || DEFAULT_VLT_URL;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
