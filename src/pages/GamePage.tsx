import { Suspense, useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { GameRegistry } from '../engine/GameRegistry';
import { ScoreEngine } from '../engine/ScoreEngine';
import { AnalyticsEngine } from '../engine/AnalyticsEngine';
import { usePlayerStore } from '../stores/playerStore';
import { GameShell } from '../components/game/GameShell';
import { PlayerCustomizationPanel } from '../components/multiplayer/PlayerCustomizationPanel';
import type { PersonalBest } from '../types/player';

import { getGameComponent } from '../utils/gameCache';

export default function GamePage() {
  const { slug } = useParams<{ slug: string }>();
  const { player, favorites, toggleFavorite } = usePlayerStore();
  const [playing, setPlaying] = useState(()=>new URLSearchParams(window.location.search).get('play')==='1' &&
    ['typing-race','puff-patrol','hrsh-karts'].includes(slug ?? ''));
  const [personalBest, setPersonalBest] = useState<PersonalBest | null>(null);

  const game = useMemo(() => slug ? GameRegistry.getBySlug(slug) : undefined, [slug]);
  const isFav = game ? favorites.includes(game.id) : false;

  useEffect(() => {
    if (!game) return;

    AnalyticsEngine.track('GAME_OPEN', { gameId: game.id });

  }, [game]);

  useEffect(() => {
    if (player && game) {
      ScoreEngine.getPersonalBest(player.id, game.id, game.modes[0]?.id || 'classic').then((pb) => {
        setPersonalBest(pb || null);
      });
    }
  }, [player, game]);

  if (!game) {
    return (
      <div className="text-center py-20">
        <div className="text-4xl mb-4">🎮</div>
        <h1 className="text-xl font-bold mb-2">Game not found</h1>
        <Link to="/games" className="text-hrsh-accent hover:underline text-sm">Browse games →</Link>
      </div>
    );
  }

  const handleToggleFavorite = async () => {
    if (!player) return;
    await toggleFavorite(game.id);
  };

  // Lazy-load game component safely
  const GameComponent = game ? getGameComponent(game) : null;

  if (playing) {
    return (
      <GameShell game={game} onQuit={() => setPlaying(false)}>
        {(props) => (
          <Suspense fallback={
            <div className="flex items-center justify-center py-20">
              <div className="w-8 h-8 border-2 border-hrsh-accent border-t-transparent rounded-full animate-spin" />
            </div>
          }>
            <GameComponent {...props} />
          </Suspense>
        )}
      </GameShell>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-text-muted">
        <Link to="/games" className="hover:text-text-secondary transition-colors">Games</Link>
        <span>/</span>
        <span className="text-text-primary">{game.title}</span>
      </nav>

      {/* Game header */}
      <div className="bg-surface-raised border border-border-default rounded-2xl p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-xl flex items-center justify-center text-3xl"
              style={{ backgroundColor: `${game.color}15` }}
            >
              {game.icon}
            </div>
            <div>
              <h1 className="text-2xl font-bold">{game.title}</h1>
              <p className="text-text-muted text-sm mt-0.5">{game.shortDescription}</p>
              <div className="flex items-center gap-2 mt-2">
                <span
                  className="text-xs font-medium px-2 py-0.5 rounded-md uppercase tracking-wider"
                  style={{ backgroundColor: `${game.color}20`, color: game.color }}
                >
                  {game.category}
                </span>
                {game.multiplayer && (
                  <span className="text-xs text-text-muted">{game.minPlayers}–{game.maxPlayers} players</span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={handleToggleFavorite}
            className="text-xl hover:scale-110 transition-transform"
            aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
          >
            {isFav ? '❤️' : '🤍'}
          </button>
        </div>

        {/* Personal Best */}
        {personalBest && (
          <div className="mt-4 pt-4 border-t border-border-default flex items-center gap-3">
            <span className="text-sm text-text-muted">Personal Best:</span>
            <span className="font-mono font-bold" style={{ color: game.color }}>
              {personalBest.score.toLocaleString()}
            </span>
          </div>
        )}

        {/* Game Customization */}
        {game.customizationSchema && (
          <details className="mt-6 pt-4 border-t border-border-default">
            <summary className="cursor-pointer font-bold text-sm">Customize your game</summary>
            <PlayerCustomizationPanel gameId={game.id} standalone={false} onCustomizationChange={(c) => {
              // Optionally we can update playerStore here or let GameComponent pull it
              usePlayerStore.getState().updateSettings({
                 customizations: { ...(usePlayerStore.getState().settings?.customizations || {}), [game.id]: c }
              });
            }} />
          </details>
        )}

        {/* Play button */}
        <div className="mt-6 flex gap-4 flex-wrap">
          {game.multiplayer && <Link className="rounded-xl bg-cyan-300 text-indigo-950 px-6 py-3 font-black" to={`/room/create?game=${game.id}`}>Play with friends →</Link>}
          {!['imposter','word-guesser','snake-arena','chess'].includes(game.id) && <button
            onClick={() => setPlaying(true)}
            className="w-full sm:w-auto px-10 py-3.5 btn-3d btn-3d-primary text-sm"
          >
            ▶ Play Now
          </button>}
        </div>
      </div>

      {/* How to Play */}
      <div className="bg-surface-raised border border-border-default rounded-2xl p-6">
        <h2 className="text-base font-semibold mb-3">How to Play</h2>
        <p className="text-text-secondary text-sm leading-relaxed">{game.description}</p>

        {/* Controls */}
        <div className="mt-4 pt-4 border-t border-border-default">
          <h3 className="text-sm font-semibold mb-2">Controls</h3>
          <div className="flex flex-wrap gap-2">
            {game.controls.keyboard?.map((key) => (
              <span key={key} className="px-2.5 py-1 bg-surface-base border border-border-default rounded-lg text-xs text-text-secondary font-mono">
                {key}
              </span>
            ))}
            {game.controls.touch && (
              <span className="px-2.5 py-1 bg-surface-base border border-border-default rounded-lg text-xs text-text-secondary">
                Touch
              </span>
            )}
            {game.controls.gamepad && (
              <span className="px-2.5 py-1 bg-surface-base border border-border-default rounded-lg text-xs text-text-secondary">
                Gamepad
              </span>
            )}
          </div>
        </div>

        {/* Modes */}
        {game.modes.length > 1 && (
          <div className="mt-4 pt-4 border-t border-border-default">
            <h3 className="text-sm font-semibold mb-2">Modes</h3>
            <div className="flex flex-wrap gap-2">
              {game.modes.map((mode) => (
                <div key={mode.id} className="px-3 py-1.5 bg-surface-base border border-border-default rounded-lg">
                  <div className="text-xs font-medium">{mode.label}</div>
                  {mode.description && <div className="text-[10px] text-text-muted">{mode.description}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pro Tips & Strategy for SEO and Gameplay */}
        <div className="mt-4 pt-4 border-t border-border-default">
          <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
            <span>💡</span> Pro Tips & High-Score Strategy
          </h3>
          <ul className="space-y-1.5 text-xs text-text-secondary list-disc list-inside">
            {game.id === 'ball-smash' ? (
              <>
                <li><strong>Angle your shots:</strong> Hit the ball towards the outer edges of your paddle to send it at steep diagonal angles.</li>
                <li><strong>Stack power-ups:</strong> Combine <em>Wide Paddle</em> with <em>Multi-Ball</em> or <em>Lasers</em> for effortless board cleanses.</li>
                <li><strong>Tunnel to the top:</strong> Fireball punches through multiple bricks without bouncing, letting balls bounce wildly behind brick formations.</li>
              </>
            ) : game.id === 'bloppy' ? (
              <>
                <li><strong>Reserve center clearance:</strong> Keep the middle of the 8×8 grid open so large 3×3 squares and 5-tile bars always fit.</li>
                <li><strong>Chain simultaneous clears:</strong> Clearing both a row and column in the same turn triggers massive multiplier combo bonuses!</li>
                <li><strong>Save power-ups:</strong> Deploy bombs and shuffles when your remaining moves are tight to preserve your streak.</li>
              </>
            ) : (
              <>
                <li>{game.id==='typing'?'Aim for steady accuracy first. Use the missed-word drill after a round to practice harder keys.':game.multiplayer?'Choose Play with friends, then share the five-character room code with your group.':'Try one short round to learn the controls, then compare your score with your personal best.'}</li>
              </>
            )}
          </ul>
        </div>
      </div>

      {/* Frequently Asked Questions */}
      <div className="bg-surface-raised border border-border-default rounded-2xl p-6">
        <h2 className="text-base font-semibold mb-3">Frequently Asked Questions</h2>
        <div className="space-y-3 text-xs">
          <div>
            <h3 className="font-semibold text-text-primary">Is {game.title} free to play?</h3>
            <p className="text-text-secondary mt-0.5">Yes! All games on HRSH Arcade are 100% free to play directly in your web browser with no downloads or installation required.</p>
          </div>
          <div>
            <h3 className="font-semibold text-text-primary">Can I play {game.title} on mobile devices?</h3>
            <p className="text-text-secondary mt-0.5">{game.controls.touch ? 'Yes. You can play in a mobile browser with touch controls.' : 'For this game, use a desktop browser with a keyboard.'}</p>
          </div>
        </div>
      </div>

      {/* Related games */}
      <div>
        <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wider mb-3">More {game.category} games</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {GameRegistry.getByCategory(game.category)
            .filter((g) => g.id !== game.id)
            .slice(0, 3)
            .map((g) => (
              <Link
                key={g.id}
                to={`/games/${g.slug}`}
                onClick={() => setPlaying(false)}
                className="flex items-center gap-3 bg-surface-raised border border-border-default rounded-xl px-3 py-2.5 hover:border-border-accent transition-colors"
              >
                <span className="text-xl">{g.icon}</span>
                <div>
                  <div className="text-xs font-medium">{g.title}</div>
                  <div className="text-[10px] text-text-muted">{g.shortDescription}</div>
                </div>
              </Link>
            ))}
        </div>
      </div>
    </div>
  );
}
