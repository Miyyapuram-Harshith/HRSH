import { useEffect, useState } from 'react';
import { useGameStore } from '../../stores/gameStore';


const RARITY_COLORS: Record<string, string> = {
  common: '#a1a1aa',
  uncommon: '#22c55e',
  rare: '#3b82f6',
  epic: '#a855f7',
  legendary: '#f59e0b',
};

export function AchievementToast() {
  const current=useGameStore(s=>s.recentAchievements[0]);
  const [isExiting,setIsExiting]=useState(false);
  useEffect(()=>{
    if (!current) return;
    const slide=setTimeout(()=>setIsExiting(true),4000);
    const dismiss=setTimeout(()=>{
      setIsExiting(false);
      useGameStore.setState(s=>({recentAchievements:s.recentAchievements.slice(1)}));
    },4300);
    return ()=>{clearTimeout(slide);clearTimeout(dismiss)};
  },[current]);

  if (!current) return null;

  const rarityColor = RARITY_COLORS[current.rarity] || RARITY_COLORS.common;

  return (
    <div
      className={`fixed top-4 right-4 z-[100] ${
        isExiting ? 'animate-[slide-out-right_0.3s_ease-in_forwards]' : 'animate-[slide-in-right_0.3s_ease-out]'
      }`}
      role="alert"
      aria-live="polite"
    >
      <div
        className="bg-surface-raised border rounded-xl px-4 py-3 shadow-elevated min-w-[260px] max-w-[320px] overflow-hidden"
        style={{ borderColor: `${rarityColor}50` }}
      >
        <div className="flex items-center gap-3">
          <span className="text-2xl animate-[bounce-in_0.5s_ease-out]">{current.icon}</span>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: rarityColor }}>
              Achievement Unlocked
            </div>
            <div className="text-sm font-medium text-text-primary truncate">{current.title}</div>
            <div className="text-xs text-text-muted truncate">{current.description}</div>
          </div>
        </div>
        {/* Auto-dismiss progress bar */}
        <div className="mt-2 -mx-4 -mb-3">
          <div className="h-0.5 rounded-b-xl" style={{ backgroundColor: rarityColor, animation: 'toast-progress 4s linear forwards' }} />
        </div>
      </div>
    </div>
  );
}
