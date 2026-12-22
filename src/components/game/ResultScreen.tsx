import { useState, useEffect } from 'react';
import { ShareEngine } from '../../engine/ShareEngine';
import { PaceGraph } from '../../games/typing/TypingArea';
import { Link } from 'react-router-dom';
import { usePlayerStore } from '../../stores/playerStore';
import { Confetti } from '../shared/LoadingStates';
import type { GameMetadata, GameResult } from '../../types/game';

interface ResultScreenProps {
  game: GameMetadata;
  result: GameResult;
  isPersonalBest: boolean;
  xpGained?: number;
  onPlayAgain: () => void;
}

const formatDuration = (ms: number) => {
  if (!Number.isFinite(ms)) return '0s';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const remainder = s % 60;
  return m > 0 ? `${m}m ${remainder}s` : `${s}s`;
};

// Isolated Components
const ResultSummary = ({ result, game, isPersonalBest }: any) => {
  const score = Number.isFinite(result.score) ? result.score : 0;
  return (
    <div className="mb-5">
      <div className="text-3xl mb-2 animate-[bounce-in_0.5s_ease-out]">
        {result.won ? '🎉' : '💪'}
      </div>
      <h2 className="text-xl font-bold mb-1">
        {game.id === 'typing' ? 'Session complete' : result.won ? 'You Win!' : 'Game Over'}
      </h2>
      <div
        className="text-4xl font-bold font-mono tabular-nums animate-[pop_0.4s_ease-out]"
        style={{ color: game.color }}
      >
        {score.toLocaleString()}{game.id === 'typing' && ' WPM'}
      </div>
      {isPersonalBest && (
        <div className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 bg-status-success/10 text-status-success rounded-full text-xs font-semibold animate-[pop_0.5s_ease-out]">
          ⭐ New Personal Best!
        </div>
      )}
    </div>
  );
};

const ResultStats = ({ result }: any) => {
  const duration = Number.isFinite(result.duration) ? result.duration : 0;
  const moves = Number.isFinite(result.moves) ? result.moves : 0;
  return (
    <div className="grid grid-cols-2 gap-3 mb-5">
      <div className="bg-surface-base rounded-xl p-3">
        <div className="text-text-muted text-xs mb-0.5">Duration</div>
        <div className="font-mono text-sm font-semibold">{formatDuration(duration)}</div>
      </div>
      <div className="bg-surface-base rounded-xl p-3">
        <div className="text-text-muted text-xs mb-0.5">Moves</div>
        <div className="font-mono text-sm font-semibold">{moves || '—'}</div>
      </div>
    </div>
  );
};

const ResultGameData = ({ result, game }: any) => {
  const data = result.data || result.stats || {};
  if (!data || Object.keys(data).length === 0) return null;

  return (
    <div className="mb-5 text-sm">
      {'wpm' in data && Boolean(data.wpm) && (
        <div className="text-text-secondary">
          <span className="font-mono font-bold" style={{ color: game.color }}>{String(data.wpm)}</span> WPM
          {'accuracy' in data && Boolean(data.accuracy) && <span className="text-text-muted"> · {String(data.accuracy)}% accuracy</span>}
        </div>
      )}
      {'reactionTime' in data && Boolean(data.reactionTime) && (
        <div className="text-text-secondary">
          <span className="font-mono font-bold" style={{ color: game.color }}>{String(data.reactionTime)}</span>ms average
        </div>
      )}
      {'bestTile' in data && Boolean(data.bestTile) && (
        <div className="text-text-secondary">
          Best tile: <span className="font-mono font-bold" style={{ color: game.color }}>{String(data.bestTile)}</span>
        </div>
      )}
    </div>
  );
};

const ResultMoments = ({ moments }: { moments: any[] }) => {
  if (!Array.isArray(moments) || moments.length === 0) return null;
  return (
    <div className="mb-4 flex flex-wrap justify-center gap-2">
      {moments.map((m: any, i: number) => {
        if (!m || typeof m.type !== 'string') return null;
        return (
          <span key={m.id || i} className="px-2 py-1 bg-surface-base border border-border-default rounded-full text-xs font-bold text-hrsh-accent animate-[scale-in_0.3s_ease-out]">
            ✨ {m.type.replace('_', ' ')}
          </span>
        );
      })}
    </div>
  );
};

const ResultCommentary = ({ commentary }: { commentary: string[] }) => {
  if (!Array.isArray(commentary) || commentary.length === 0) return null;
  return (
    <div className="mb-6 p-4 bg-surface-base rounded-xl border border-border-default italic text-sm text-text-secondary">
      {commentary.map((line: string, i: number) => {
        if (typeof line !== 'string') return null;
        return <p key={i} className={i > 0 ? "mt-2" : ""}>"{line}"</p>;
      })}
    </div>
  );
};

const ResultActions = ({ onPlayAgain, game, result }: Pick<ResultScreenProps,'onPlayAgain'|'game'|'result'>) => {
  const [message, setMessage] = useState('');
  const score = Number.isFinite(result.score) ? result.score : 0;
  return (
    <div className="space-y-4">
      <button
        onClick={onPlayAgain}
        autoFocus
        className="w-full px-4 py-3.5 btn-3d btn-3d-primary text-sm"
      >
        Play Again
      </button>
      
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={async () => setMessage(await ShareEngine.shareResult(game.id,score,result.data))}
          className="px-4 py-3 btn-3d btn-3d-secondary text-xs"
        >
          📤 Share
        </button>
        {game.multiplayer ?
          <Link to={`/room/create?game=${game.id}`} className="px-4 py-3 btn-3d btn-3d-secondary text-xs">
            Play friends
          </Link> :
          <button onClick={async () => setMessage(await ShareEngine.shareChallenge(game.id,score))}
            className="px-4 py-3 btn-3d btn-3d-secondary text-xs">
            Challenge
          </button>}
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}

      <Link
        to="/"
        className="block w-full px-4 py-2.5 bg-transparent hover:bg-surface-base text-text-muted hover:text-text-primary text-center font-semibold rounded-xl text-xs transition-colors"
      >
        Home
      </Link>
    </div>
  );
};

export function ResultScreen({ game, result, isPersonalBest, xpGained = 0, onPlayAgain }: ResultScreenProps) {
  const { streak } = usePlayerStore();
  const [showConfetti, setShowConfetti] = useState(isPersonalBest || result.won);

  useEffect(() => {
    if (isPersonalBest || result.won) {

      const timer = setTimeout(() => setShowConfetti(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [isPersonalBest, result.won]);

  // Safe destructuring
  const safeResult = result || {} as GameResult;
  const momentsRaw = safeResult.moments || safeResult.data?.moments;
  const moments = Array.isArray(momentsRaw) ? momentsRaw : [];

  const commentaryRaw = safeResult.commentary || safeResult.data?.commentary;
  const commentary = Array.isArray(commentaryRaw) 
    ? commentaryRaw 
    : (typeof commentaryRaw === 'string' ? [commentaryRaw] : []);

  const safeXpGained = Number.isFinite(xpGained) ? xpGained : 0;
  const currentStreak = streak?.currentStreak && Number.isFinite(streak.currentStreak) ? streak.currentStreak : 0;

  return (
    <>
      <Confetti active={showConfetti} />
      <div className="fixed inset-0 z-[90] bg-surface-base/90 backdrop-blur-md flex items-center justify-center p-4 animate-[fade-in_0.2s_ease-out]">
        <div className="w-full max-w-sm bg-surface-raised border border-border-default rounded-2xl max-h-[92dvh] overflow-y-auto animate-[scale-in_0.3s_ease-out] text-center">
          <div className="p-6">
            <ResultSummary result={safeResult} game={game} isPersonalBest={isPersonalBest} />
            {game.id === 'typing' ? <div className="text-sm mb-4">
              <div className="text-cyan-300"><PaceGraph samples={Array.isArray(result.data.samples)?result.data.samples:[]}/></div>
              <p>{Number(result.data.accuracy)}% accuracy · {Number(result.data.best)} clean keys in a row</p>
              {result.data.errors && typeof result.data.errors==='object' ? <div className="flex justify-center gap-2 flex-wrap my-2">
                {Object.entries(result.data.errors).sort((a,b)=>Number(b[1])-Number(a[1])).slice(0,5).map(([letter,n])=>
                  <kbd className="text-pink-200 bg-pink-400/10 rounded-lg px-2 py-1" key={letter}>{letter===' '?'Space':letter} ×{String(n)}</kbd>)}
              </div> : null}
              <p>{Number(result.data.misses)} misses · {formatDuration(result.duration)}</p>
              {Array.isArray(result.data.review) && result.data.review.length > 0 && <button className="mt-3 rounded-xl py-3 px-4 bg-cyan-300 text-indigo-950 font-bold" onClick={()=>{
                try { sessionStorage.setItem('typing.drill','yes') } catch { /* optional */ }
                onPlayAgain()
              }}>Practice missed words → {result.data.review.slice(0,3).join(' · ')}</button>}
            </div> : <ResultStats result={safeResult} />}

            {/* XP Gain */}
            {safeXpGained > 0 && (
              <div className="mb-5 bg-surface-base rounded-xl p-3 animate-[slide-up_0.4s_ease-out_0.3s_both]">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-text-muted">XP Earned</span>
                  <span className="text-sm font-bold text-xp-bar">+{safeXpGained} XP</span>
                </div>
                <div className="xp-bar">
                  <div className="xp-bar-fill" style={{ width: '60%', animation: 'progress-fill 1s ease-out 0.5s both' }} />
                </div>
              </div>
            )}

            {/* Streak */}
            {currentStreak > 0 && (
              <div className="mb-5 flex items-center justify-center gap-2 text-sm">
                <span>🔥</span>
                <span className="text-status-warning font-semibold">{currentStreak} day streak</span>
              </div>
            )}

            {game.id !== 'typing' && <ResultGameData result={safeResult} game={game} />}
            <ResultMoments moments={moments} />
            {game.id !== 'typing' && <ResultCommentary commentary={commentary} />}
            <ResultActions onPlayAgain={onPlayAgain} game={game} result={safeResult} />
          </div>
        </div>
      </div>
    </>
  );
}
