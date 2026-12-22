import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlayerStore } from '../../stores/playerStore';

export function Onboarding() {
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { setName: saveName, pendingDestination, setPendingDestination } = usePlayerStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();

    if (trimmed.length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }

    if (/[@<>]|[0-9]{5}/.test(trimmed)) {
      setError('Try a nickname without contact details or special symbols.');
      return;
    }
    if (trimmed.length > 20) {
      setError('Name must be 20 characters or fewer.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Check if there's a preserved destination (e.g., /room/XYZ)
      const currentPath = window.location.pathname;
      const target = pendingDestination || (currentPath !== '/' && currentPath !== '' ? currentPath : null);

      if (target && target !== '/') {
        setPendingDestination(null);
        navigate(target, { replace: true });
      }

      await saveName(trimmed);
    } catch (err: any) {
      console.error('[Onboarding] Error creating player profile:', err);
      setError(err?.message || 'Could not save player profile. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen arcade-sky flex items-center justify-center px-4">
      <div className="w-full max-w-sm animate-[scale-in_0.3s_ease-out]">
        <div className="text-center mb-8">
          <div className="orbit-buddy mx-auto mb-6" aria-hidden="true"><i /></div>
          <h1 className="text-5xl font-black tracking-tighter mb-2">HRSH<span className="text-lime-300">.</span></h1>
          <p className="text-text-secondary text-sm">Your very own pocket arcade</p>
        </div>

        <div className="bg-surface-raised border border-border-default rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-semibold mb-1">Pick a pilot name</h2>
          <p className="text-text-muted text-sm mb-6">Friends will see it in games. Leave out your real name, school and contact details.</p>

          {error && (
            <div className="mb-4 p-3 bg-status-danger/10 border border-status-danger/20 rounded-xl text-xs text-status-danger flex items-start gap-2">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="player-name" className="sr-only">Player name</label>
              <input
                id="player-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                disabled={isSubmitting}
                placeholder="Try PixelPanda"
                maxLength={20}
                autoFocus
                className="w-full bg-surface-base border border-border-default rounded-xl px-4 py-3 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-hrsh-accent focus:ring-1 focus:ring-hrsh-accent transition-colors text-sm disabled:opacity-50"
              />
              <p className="text-text-muted text-xs mt-2">2–20 characters. You can change this later.</p>
            </div>

            <div className="flex gap-2 flex-wrap">
              {['NovaFox','PixelPanda','OrbitOwl'].map(tag => <button key={tag} type="button" onClick={() => { setName(tag); setError(null) }} className="px-3 py-2 rounded-full bg-surface-overlay text-xs font-bold hover:bg-hrsh-accent">{tag}</button>)}
            </div>
            <button
              type="submit"
              disabled={name.trim().length < 2 || isSubmitting}
              className="w-full bg-hrsh-accent hover:bg-hrsh-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl px-4 py-3 text-sm transition-all duration-150 active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Setting up profile...</span>
                </>
              ) : (
                <span>Continue</span>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-text-muted text-xs mt-6">
          This browser remembers you. We save your nickname, random player ID and game stats in Cloudflare D1. <a className="underline" href="/privacy">Privacy</a>
        </p>
      </div>
    </div>
  );
}

