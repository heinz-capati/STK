import { useState, type FormEvent } from 'react';
import { Lock, Terminal } from 'lucide-react';
import { allowedEmail, isSupabaseConfigured, supabase } from '../lib/supabase';
import { StkLogo } from './StkLogo';

interface AuthScreenProps {
  externalError?: string | null;
}

export function AuthScreen({ externalError }: AuthScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (allowedEmail && trimmedEmail !== allowedEmail) {
      setError('ACCESS RESTRICTED TO AUTHORIZED OPERATOR.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (signInError) setError(signInError.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = error ?? externalError ?? null;

  return (
    <div className="min-h-dvh bg-[#0A0A0A] text-[#F5F5F5] flex items-center justify-center px-5">
      <div className="w-full max-w-[360px] bg-[#111111] border border-[#1F1F1F] p-6">
        <div className="flex items-center justify-between pb-5 border-b border-[#1F1F1F]">
          <StkLogo size={22} />
          <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] text-[#888888]">
            <Lock size={11} strokeWidth={1.5} />
            <span>LOCKED</span>
          </div>
        </div>

        {isSupabaseConfigured ? (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block font-mono text-[10px] tracking-[0.16em] text-[#888888] uppercase"
              >
                Email
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@domain.com"
                className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2.5 text-base lg:text-[13px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block font-mono text-[10px] tracking-[0.16em] text-[#888888] uppercase"
              >
                Password
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#0A0A0A] border border-[#1F1F1F] px-3 py-2.5 font-mono text-base lg:text-[13px] text-[#F5F5F5] placeholder:text-[#555555] focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            {displayError && (
              <div className="border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 font-mono text-[11px] text-[#F5F5F5]">
                <span className="text-[#888888] mr-1.5">ERR</span>
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#00E5FF] text-[#0A0A0A] font-mono text-[12px] font-semibold tracking-[0.16em] py-2.5 uppercase hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'VERIFYING...' : 'ENTER STK'}
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="border border-[#1F1F1F] bg-[#0A0A0A] p-3.5 space-y-2">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#888888] uppercase">
                <Terminal size={12} strokeWidth={1.5} />
                <span>Supabase Configuration Required</span>
              </div>
              <p className="text-[12px] leading-relaxed text-[#888888]">
                Set <code className="font-mono text-[#F5F5F5]">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono text-[#F5F5F5]">VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code className="font-mono text-[#F5F5F5]">.env.local</code>, then apply{' '}
                <code className="font-mono text-[#F5F5F5]">supabase/schema.sql</code>.
              </p>
            </div>

            {displayError && (
              <div className="border border-[#1F1F1F] bg-[#0A0A0A] px-3 py-2 font-mono text-[11px] text-[#F5F5F5]">
                {displayError}
              </div>
            )}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-[#1F1F1F] flex items-center justify-between font-mono text-[10px] text-[#555555]">
          <span>SINGLE-USER LOCK</span>
          <span>IDLE 5M</span>
        </div>
      </div>
    </div>
  );
}
