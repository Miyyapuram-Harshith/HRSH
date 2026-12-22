import React, { useEffectEvent, useEffect, useRef, useState, useCallback } from 'react';
import type { GameComponentProps, GameResult } from '../../types/game';

// ============================================================
// Block Smash (Ball Smash) Game
// Converted to React / TypeScript (TSX)
// ============================================================

const W = 450;
const H = 700;
const TOP = 62;
const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type GameMode = 'menu' | 'ready' | 'play' | 'pause' | 'clear' | 'over';
type DifficultyLevel = 'easy' | 'normal' | 'hard';
type PowerType = 'W' | 'M' | 'S' | 'F' | 'L' | 'H';

interface PowerDef {
  c: string;
  l: string;
  n: string;
  d?: number;
}

const DIFF: Record<DifficultyLevel, { speed: number; lives: number; paddle: number }> = {
  easy: { speed: 320, lives: 4, paddle: 112 },
  normal: { speed: 370, lives: 3, paddle: 96 },
  hard: { speed: 425, lives: 3, paddle: 80 },
};

const PU: Record<PowerType, PowerDef> = {
  W: { c: '#22d3ee', l: 'W', n: 'WIDE PADDLE', d: 12 },
  M: { c: '#e879f9', l: 'M', n: 'MULTI-BALL' },
  S: { c: '#60a5fa', l: 'S', n: 'SLOW-MO', d: 10 },
  F: { c: '#fb923c', l: 'F', n: 'FIREBALL', d: 8 },
  L: { c: '#f87171', l: 'L', n: 'LASER', d: 10 },
  H: { c: '#fb7185', l: '\u2665', n: '+1 LIFE' },
};

const DROPS: PowerType[] = ['W', 'W', 'W', 'M', 'M', 'M', 'S', 'S', 'F', 'F', 'L', 'L', 'L', 'H'];

const ART = [
  ['XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX'],
  ['..XX.XX..', '.XXXXXXX.', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  ['X.X.X.X.X', '.X.X.X.X.', 'X.X.X.X.X', '.X.X.X.X.', 'X.X.X.X.X', 'XXXXXXXXX'],
  ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  ['..X...X..', '...X.X...', '..XXXXX..', '.XX.X.XX.', 'XXXXXXXXX', 'X.XXXXX.X', 'X.X...X.X', '...XX.XX.'],
  ['XXXXXXXXX', 'X.......X', 'X.XXXXX.X', 'X.X...X.X', 'X.X.X.X.X', 'X.X...X.X', 'X.XXXXX.X', 'X.......X', 'XXXXXXXXX'],
  ['XXXXXXXXX', '.........', 'XXXXXXXXX', '.........', 'XXXXXXXXX', '.........', 'XXXXXXXXX'],
  ['.XXXXXXX.', 'XXXXXXXXX', 'XX.XXX.XX', 'XXXXXXXXX', 'XX.XXX.XX', 'XXX...XXX', '.XXXXXXX.'],
  ['XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
];

function randomArt(): string[] {
  const rows: string[] = [];
  const n = 6 + ((Math.random() * 3) | 0);
  for (let r = 0; r < n; r++) {
    const half: string[] = [];
    for (let c = 0; c < 5; c++) {
      half.push(Math.random() < 0.72 ? 'X' : '.');
    }
    rows.push(half.concat(half.slice(0, 4).reverse()).join(''));
  }
  rows[0] = 'XXXXXXXXX';
  return rows;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  stuck: boolean;
  trail: { x: number; y: number }[];
}

function decayBrickFlashes(bricks: Brick[], dt: number) {
  for (const brick of bricks) {
    if (brick.flash > 0) brick.flash = Math.max(0, brick.flash - dt * 5);
  }
}

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  max: number;
  type: 'n' | 's' | 'e';
  hue: number;
  alive: boolean;
  flash: number;
  t0: number;
  delay: number;
}

interface PowerUpItem {
  x: number;
  y: number;
  vy: number;
  type: PowerType;
  wob: number;
}

interface Bolt {
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  g: number;
  rot: number;
  vr: number;
  kind: 'sq' | 'ring';
  r1?: number;
}

interface FloatText {
  x: number;
  y: number;
  txt: string;
  color: string;
  size: number;
  life: number;
  max: number;
}

interface TimerItem {
  t: number;
  fn: () => void;
}

const KEY = 'blocksmash.v1';

interface SettingsData {
  sound: boolean;
  vib: boolean;
  shake: boolean;
  lowfx: boolean;
  diff: DifficultyLevel;
}

interface SaveData {
  best: number;
  bestLevel: number;
  set: SettingsData;
}

const defaultSave: SaveData = {
  best: 0,
  bestLevel: 1,
  set: {
    sound: true,
    vib: true,
    shake: true,
    lowfx: false,
    diff: 'normal',
  },
};

function loadSave(): SaveData {
  if (typeof window === 'undefined') return defaultSave;
  let hadSave = false;
  const save: SaveData = {
    best: 0,
    bestLevel: 1,
    set: { ...defaultSave.set },
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed) {
        hadSave = true;
        save.best = parsed.best | 0;
        save.bestLevel = (parsed.bestLevel | 0) || 1;
        Object.assign(save.set, parsed.set || {});
      }
    }
  } catch {}

  if (!hadSave && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    save.set.shake = false;
  }
  return save;
}

const createStars = () =>
  Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    z: Math.random() * 0.9 + 0.1,
    tw: Math.random() * 6,
  }));

const createFloaters = () =>
  Array.from({ length: 12 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    s: 14 + Math.random() * 28,
    vy: 8 + Math.random() * 16,
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.6,
    h: Math.random() * 360,
  }));

function checkIsMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const isNarrow = window.innerWidth <= 768;
  const hasCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const isTouch = hasCoarse || ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  return isNarrow || (isTouch && window.innerWidth < 1024 && window.innerHeight >= window.innerWidth);
}

interface AdSenseUnitProps {
  slot: string;
  client?: string;
  format?: string;
  responsive?: boolean;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
}

function AdSenseUnit({
  slot,
  client = 'ca-pub-1901141379807985',
  format = 'auto',
  responsive = true,
  className = '',
  style,
  label = 'Advertisement',
}: AdSenseUnitProps) {
  const adRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    // 1. Ensure external script tag is present in <head>
    if (typeof document !== 'undefined' && !document.querySelector('script[src*="pagead2.googlesyndication.com"]')) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    // 2. Initialize ad push safely after mount and layout
    const timer = setTimeout(() => {
      if (pushedRef.current) return;
      const el = adRef.current;
      if (!el) return;

      // Avoid duplicate push if already handled by Google AdSense
      if (el.getAttribute('data-adsbygoogle-status')) return;

      try {
        const win = window as unknown as { adsbygoogle?: unknown[] };
        win.adsbygoogle = win.adsbygoogle || [];
        win.adsbygoogle.push({});
        pushedRef.current = true;
      } catch (err) {
        // Silently catch ad-blocker or duplicate push notices
        console.warn('AdSense notice:', err);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
    };
  }, [client, slot]);

  return (
    <div className={`bs-ad-container ${className}`} style={style}>
      {label && <span className="bs-ad-label">{label}</span>}
      <ins
        ref={adRef}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive={responsive ? 'true' : 'false'}
      />
    </div>
  );
}

export function BallSmash({
  onGameStart,
  onGameEnd,
  onScoreUpdate,
  isPaused,
  onPause,
  onResume,
  onMenu,
}: Partial<GameComponentProps> = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mobileAdRef = useRef<HTMLDivElement>(null);

  const initialSave = loadSave();

  const [screen, setScreen] = useState<'menu' | 'help' | 'settings' | 'pause' | 'over' | null>('menu');
  const [modeState, setModeState] = useState<GameMode>('menu');
  const [bestScore, setBestScore] = useState<number>(initialSave.best);
  const [gameOverScore, setGameOverScore] = useState<number>(0);
  const [gameOverBest, setGameOverBest] = useState<number>(0);
  const [gameOverLevel, setGameOverLevel] = useState<number>(1);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const [isCoarse] = useState<boolean>(
    () => typeof window !== 'undefined' && !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return !!(
      document.fullscreenElement ||
      (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
    );
  });
  const [isMobileView, setIsMobileView] = useState<boolean>(() => checkIsMobile());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [showPcSideAds, setShowPcSideAds] = useState<boolean>(false);

  const [canFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return !!(
      document.fullscreenEnabled ||
      (document as unknown as { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled ||
      document.documentElement.requestFullscreen ||
      (document.documentElement as unknown as { webkitRequestFullscreen?: () => void }).webkitRequestFullscreen
    );
  });

  const [settings, setSettings] = useState<SettingsData>(initialSave.set);

  const saveRef = useRef<SaveData>(initialSave);
  const settingsRef = useRef<SettingsData>(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const currentScreenRef = useRef<'menu' | 'help' | 'settings' | 'pause' | 'over' | null>('menu');
  const setFromRef = useRef<'menu' | 'help' | 'settings' | 'pause' | 'over' | null>('menu');
  const activeTimeouts = useRef<number[]>([]);
  const scaleRef = useRef<number>(1);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Entities and runtime state kept in refs for 60fps canvas loop
  const ballsRef = useRef<Ball[]>([]);
  const bricksRef = useRef<Brick[]>([]);
  const pupsRef = useRef<PowerUpItem[]>([]);
  const boltsRef = useRef<Bolt[]>([]);
  const partsRef = useRef<Particle[]>([]);
  const textsRef = useRef<FloatText[]>([]);
  const timersRef = useRef<TimerItem[]>([]);
  const keysRef = useRef<Set<string>>(new Set());

  const paddleRef = useRef({
    x: W / 2,
    tx: W / 2,
    y: H - 78,
    w: 96,
    bw: 96,
    h: 14,
    pulse: 0,
  });

  const timeRef = useRef<number>(0);

  const gameStateRef = useRef({
    mode: 'menu' as GameMode,
    prev: 'play' as GameMode,
    score: 0,
    disp: 0,
    level: 1,
    lives: 3,
    combo: 1,
    comboPop: 0,
    remaining: 0,
    speed: 370,
    time: 0,
    shake: 0,
    flash: 0,
    flashCol: '#fff',
    fx: { W: 0, S: 0, F: 0, L: 0 } as Record<string, number>,
    laserCd: 0,
    newBest: false,
    introT: 0,
    banner: null as { t: number; text: string; sub: string } | null,
    hueBase: 0,
    sinceDrop: 0,
    diff: DIFF.normal,
    firstHint: true,
  });

  const starsRef = useRef(createStars());
  const floatersRef = useRef(createFloaters());

  const setMode = useCallback((m: GameMode) => {
    gameStateRef.current.mode = m;
    setModeState(m);
  }, []);

  const showScreen = useCallback((name: 'menu' | 'help' | 'settings' | 'pause' | 'over' | null) => {
    currentScreenRef.current = name;
    setScreen(name);
  }, []);

  const later = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(fn, ms);
    activeTimeouts.current.push(id);
    return id;
  }, []);

  // Audio & Haptics
  const audio = useCallback(() => {
    if (!audioCtxRef.current && typeof window !== 'undefined') {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtxRef.current = new AudioCtx();
        }
      } catch {}
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      try {
        audioCtxRef.current.resume();
      } catch {}
    }
  }, []);

  const tone = useCallback(
    (f: number, d: number, type: OscillatorType = 'sine', vol = 0.06, slide?: number) => {
      if (!settingsRef.current.sound || !audioCtxRef.current) return;
      try {
        const ctx = audioCtxRef.current;
        const t = ctx.currentTime;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (slide) {
          o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + d);
        }
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + d + 0.03);
      } catch {}
    },
    []
  );

  const vib = useCallback((p: number | number[]) => {
    if (settingsRef.current.vib && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(p);
      } catch {}
    }
  }, []);

  const sfx = useRef({
    paddle: () => tone(240, 0.08, 'triangle', 0.12, 120),
    wall: () => tone(170, 0.05, 'sine', 0.05),
    brick: (c: number) => tone(420 + Math.min(c, 10) * 48, 0.09, 'square', 0.04, 200),
    steel: () => tone(900, 0.06, 'square', 0.035, -350),
    explode: () => {
      tone(180, 0.35, 'sawtooth', 0.08, -140);
      tone(90, 0.3, 'square', 0.06, -40);
    },
    power: () => {
      tone(520, 0.09, 'triangle', 0.08);
      later(70, () => tone(700, 0.09, 'triangle', 0.08));
      later(140, () => tone(940, 0.14, 'triangle', 0.08));
    },
    laser: () => tone(1300, 0.06, 'sawtooth', 0.025, -800),
    launch: () => tone(420, 0.12, 'sine', 0.08, 380),
    lose: () => {
      tone(320, 0.5, 'sawtooth', 0.09, -240);
    },
    clear: () => {
      [523, 659, 784, 1047].forEach((f, i) => later(i * 110, () => tone(f, 0.18, 'triangle', 0.09)));
    },
    over: () => {
      [392, 330, 262, 196].forEach((f, i) => later(i * 160, () => tone(f, 0.25, 'triangle', 0.09)));
    },
  });

  const persist = useCallback(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saveRef.current));
    } catch {}
  }, []);

  const commitBest = useCallback(() => {
    const G = gameStateRef.current;
    let changed = false;
    if (G.score > saveRef.current.best) {
      if (saveRef.current.best > 0) G.newBest = true;
      saveRef.current.best = G.score;
      changed = true;
    }
    if (G.level > saveRef.current.bestLevel) {
      saveRef.current.bestLevel = G.level;
      changed = true;
    }
    if (changed) {
      persist();
      setBestScore(saveRef.current.best);
    }
  }, [persist]);

  const clearAll = useCallback(() => {
    ballsRef.current = [];
    bricksRef.current = [];
    pupsRef.current = [];
    boltsRef.current = [];
    partsRef.current = [];
    textsRef.current = [];
    timersRef.current = [];
    gameStateRef.current.banner = null;
  }, []);

  const resetFx = useCallback(() => {
    const fx = gameStateRef.current.fx;
    fx.W = fx.S = fx.F = fx.L = 0;
  }, []);

  const curSpeed = useCallback(() => {
    const G = gameStateRef.current;
    return G.speed * (G.fx.S > 0 ? 0.72 : 1);
  }, []);

  const maxParticles = useCallback(() => (settingsRef.current.lowfx ? 140 : 420), []);

  // Effects
  const burst = useCallback(
    (
      x: number,
      y: number,
      color: string,
      n: number,
      o?: { speed?: number; life?: number; size?: number; g?: number; kind?: 'sq' | 'ring'; up?: number }
    ) => {
      const opts = o || {};
      const count = settingsRef.current.lowfx ? Math.ceil(n / 2) : n;
      const parts = partsRef.current;
      const maxP = maxParticles();
      for (let i = 0; i < count; i++) {
        if (parts.length >= maxP) break;
        const a = Math.random() * 6.283;
        const s = (opts.speed || 160) * (0.3 + Math.random());
        parts.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - (opts.up || 0),
          life: 0,
          max: (opts.life || 0.7) * (0.6 + Math.random() * 0.6),
          size: (opts.size || 5) * (0.5 + Math.random()),
          color,
          g: opts.g === undefined ? 420 : opts.g,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 12,
          kind: opts.kind || 'sq',
        });
      }
    },
    [maxParticles]
  );

  const ring = useCallback((x: number, y: number, color: string, r1: number) => {
    partsRef.current.push({
      x,
      y,
      life: 0,
      max: 0.45,
      r1,
      color,
      kind: 'ring',
      vx: 0,
      vy: 0,
      g: 0,
      rot: 0,
      vr: 0,
      size: 0,
    });
  }, []);

  const confetti = useCallback(
    (n: number) => {
      const parts = partsRef.current;
      const maxP = maxParticles();
      for (let i = 0; i < n; i++) {
        if (parts.length >= maxP) break;
        parts.push({
          x: rnd(40, W - 40),
          y: rnd(TOP, H * 0.35),
          vx: rnd(-120, 120),
          vy: rnd(-300, -60),
          life: 0,
          max: rnd(1.2, 2.2),
          size: rnd(4, 8),
          color: 'hsl(' + ((Math.random() * 360) | 0) + ' 90% 60%)',
          g: 380,
          rot: Math.random() * 6,
          vr: rnd(-10, 10),
          kind: 'sq',
        });
      }
    },
    [maxParticles]
  );

  const floatText = useCallback((x: number, y: number, txt: string, color: string, size = 14) => {
    textsRef.current.push({ x, y, txt, color, size, life: 0, max: 0.9 });
  }, []);

  const multiball = useCallback(() => {
    const src = ballsRef.current.filter((b) => !b.stuck);
    const add: Ball[] = [];
    for (const b of src) {
      for (const da of [-0.5, 0.5]) {
        if (ballsRef.current.length + add.length >= 8) break;
        const a = Math.atan2(b.vy, b.vx) + da;
        const sp = Math.hypot(b.vx, b.vy);
        add.push({
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          r: 7,
          stuck: false,
          trail: [],
        });
      }
    }
    ballsRef.current.push(...add);
  }, []);

  const applyPower = useCallback(
    (t: PowerType) => {
      const G = gameStateRef.current;
      const P = paddleRef.current;
      const d = PU[t];
      if (t === 'M') multiball();
      else if (t === 'H') {
        if (G.lives < 5) G.lives++;
        else {
          G.score += 200;
          onScoreUpdate?.(G.score);
        }
      } else {
        G.fx[t] = d.d || 10;
      }
      G.score += 25;
      onScoreUpdate?.(G.score);
      sfx.current.power();
      vib(15);
      floatText(P.x, P.y - 34, d.n, d.c, 15);
      ring(P.x, P.y, d.c, 70);
      burst(P.x, P.y, d.c, 14, { speed: 200, size: 4 });
    },
    [multiball, vib, floatText, ring, burst, onScoreUpdate]
  );

  const maybeDrop = useCallback((x: number, y: number) => {
    const G = gameStateRef.current;
    G.sinceDrop++;
    if (Math.random() < 0.13 || G.sinceDrop >= 16) {
      G.sinceDrop = 0;
      pupsRef.current.push({
        x,
        y,
        vy: 125,
        type: DROPS[(Math.random() * DROPS.length) | 0],
        wob: Math.random() * 6,
      });
    }
  }, []);

  const buildLevel = useCallback((n: number) => {
    const bricks: Brick[] = [];
    const cols = 9;
    const gap = 4;
    const mx = 18;
    const bw = (W - mx * 2 - gap * (cols - 1)) / cols;
    const bh = 22;
    const y0 = TOP + 36;
    let art = ART[(n - 1) % ART.length];
    if (n > ART.length && n % 3 === 0) art = randomArt();
    const G = gameStateRef.current;
    G.hueBase = (n * 47 + 200) % 360;
    G.speed = G.diff.speed * Math.min(1.55, 1 + (n - 1) * 0.045);
    let rem = 0;
    for (let r = 0; r < art.length; r++) {
      for (let c = 0; c < cols; c++) {
        if (art[r][c] !== 'X') continue;
        let type: 'n' | 's' | 'e' = 'n';
        let hp = 1;
        if (n >= 3 && r >= 1 && (r + c) % 5 === 2) {
          type = 's';
          hp = 99;
        } else {
          if (n >= 2 && Math.random() < 0.07) type = 'e';
          if (type === 'n') {
            if (n >= 2 && Math.random() < Math.min(0.5, 0.1 * n)) hp = 2;
            if (n >= 5 && Math.random() < Math.min(0.3, 0.05 * (n - 4))) hp = 3;
          }
        }
        bricks.push({
          x: mx + c * (bw + gap),
          y: y0 + r * (bh + gap),
          w: bw,
          h: bh,
          hp,
          max: hp,
          type,
          hue: (G.hueBase + r * 26 + c * 4) % 360,
          alive: true,
          flash: 0,
          t0: G.time,
          delay: r * 0.07 + c * 0.022,
        });
        if (type !== 's') rem++;
      }
    }
    bricksRef.current = bricks;
    G.remaining = rem;
    G.introT = 2;
    G.sinceDrop = 0;
  }, []);

  const readyBall = useCallback(() => {
    const P = paddleRef.current;
    ballsRef.current = [{ x: P.x, y: P.y - 8, vx: 0, vy: 0, r: 7, stuck: true, trail: [] }];
    gameStateRef.current.combo = 1;
    setMode('ready');
  }, [setMode]);

  const launch = useCallback(() => {
    const G = gameStateRef.current;
    if (G.mode !== 'ready' || !ballsRef.current[0]) return;
    const b = ballsRef.current[0];
    const a = -Math.PI / 2 + rnd(-0.35, 0.35);
    const sp = curSpeed();
    b.stuck = false;
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    G.firstHint = false;
    setMode('play');
    sfx.current.launch();
  }, [curSpeed, setMode]);

  const levelClear = useCallback(() => {
    const G = gameStateRef.current;
    if (G.mode === 'clear') return;
    setMode('clear');
    ballsRef.current = [];
    pupsRef.current = [];
    boltsRef.current = [];
    const bonus = G.level * 100 + G.lives * 50;
    G.score += bonus;
    onScoreUpdate?.(G.score);
    G.banner = { t: 0, text: 'LEVEL ' + G.level + ' CLEAR!', sub: 'Bonus +' + bonus };
    confetti(70);
    sfx.current.clear();
    vib([30, 40, 30]);
    G.flash = 0.3;
    G.flashCol = '#ffffff';
    commitBest();
    timersRef.current.push({
      t: 2.1,
      fn: () => {
        G.level++;
        resetFx();
        G.banner = null;
        buildLevel(G.level);
        readyBall();
      },
    });
  }, [setMode, confetti, vib, commitBest, resetFx, buildLevel, readyBall, onScoreUpdate]);

  const gameOver = useCallback(() => {
    const G = gameStateRef.current;
    setMode('over');
    commitBest();
    sfx.current.over();
    setGameOverScore(G.score);
    setGameOverBest(saveRef.current.best);
    setGameOverLevel(G.level);
    setIsNewBest(G.newBest);
    if (G.newBest) confetti(80);

    try {
      if (typeof window !== 'undefined' && window.parent !== window) {
        window.parent.postMessage(
          { source: 'block-smash', type: 'gameover', score: G.score, level: G.level },
          '*'
        );
      }
    } catch {}

    const result: GameResult = {
      gameId: 'ball-smash',
      mode: settingsRef.current.diff,
      score: G.score,
      won: false,
      duration: Math.round(G.time * 1000),
      moves: G.level,
      personalBest: G.newBest,
      data: { level: G.level, score: G.score },
      timestamp: Date.now(),
    };
    onGameEnd?.(result);

    later(900, () => {
      if (gameStateRef.current.mode === 'over') showScreen('over');
    });
  }, [setMode, commitBest, confetti, later, showScreen, onGameEnd]);

  const loseLife = useCallback(() => {
    const G = gameStateRef.current;
    const P = paddleRef.current;
    G.lives--;
    G.combo = 1;
    resetFx();
    sfx.current.lose();
    vib(70);
    G.shake = 14;
    G.flash = 0.45;
    G.flashCol = '#ef4444';
    burst(P.x, P.y, '#f87171', 26, { speed: 260, size: 6 });
    if (G.lives <= 0) gameOver();
    else readyBall();
  }, [resetFx, vib, burst, gameOver, readyBall]);

  const hitBrickRef = useRef<(br: Brick, dmg: number) => void>(() => {});

  const explode = useCallback(
    (cx: number, cy: number) => {
      const G = gameStateRef.current;
      ring(cx, cy, '#fb923c', 75);
      burst(cx, cy, '#fbbf24', 26, { speed: 340, size: 6 });
      G.shake = Math.max(G.shake, 11);
      sfx.current.explode();
      vib(28);
      timersRef.current.push({
        t: 0.07,
        fn: () => {
          for (const o of bricksRef.current) {
            if (!o.alive || o.type === 's') continue;
            if (Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy) < 62) {
              hitBrickRef.current(o, 2);
            }
          }
        },
      });
    },
    [ring, burst, vib]
  );

  const brickColor = (b: Brick) => (b.type === 'e' ? '#fb923c' : 'hsl(' + b.hue + ' 90% 62%)');

  const destroy = useCallback(
    (br: Brick, cx: number, cy: number) => {
      const G = gameStateRef.current;
      br.alive = false;
      G.remaining--;
      const pts = 10 * br.max * G.combo;
      G.score += pts;
      onScoreUpdate?.(G.score);
      floatText(cx, cy, '+' + pts, G.combo >= 3 ? '#fde047' : '#ffffff', 12 + Math.min(G.combo, 8) * 1.4);
      sfx.current.brick(G.combo);
      G.combo = Math.min(G.combo + 1, 10);
      G.comboPop = 1;
      burst(cx, cy, brickColor(br), 16, { speed: 230, size: 6 });
      G.shake = Math.min(9, G.shake + 2);
      if (br.type === 'e') explode(cx, cy);
      maybeDrop(cx, cy);
      if (G.remaining <= 0) levelClear();
    },
    [floatText, burst, explode, maybeDrop, levelClear, onScoreUpdate]
  );

  const hitBrick = useCallback(
    (br: Brick, dmg: number) => {
      const G = gameStateRef.current;
      const cx = br.x + br.w / 2;
      const cy = br.y + br.h / 2;
      br.flash = 1;
      if (br.type === 's') {
        sfx.current.steel();
        burst(cx, cy, '#cbd5e1', 4, { speed: 130, size: 3, life: 0.4 });
        return;
      }
      br.hp -= dmg;
      if (br.hp > 0) {
        sfx.current.brick(G.combo);
        burst(cx, cy, brickColor(br), 5, { speed: 120, size: 3, life: 0.45 });
        G.score += 5;
        onScoreUpdate?.(G.score);
        return;
      }
      destroy(br, cx, cy);
    },
    [burst, destroy, onScoreUpdate]
  );

  useEffect(() => {
    hitBrickRef.current = hitBrick;
  }, [hitBrick]);

  const fixAngle = (b: Ball) => {
    const sp = Math.hypot(b.vx, b.vy);
    const m = sp * 0.25;
    if (Math.abs(b.vy) < m) {
      b.vy = (b.vy < 0 ? -1 : 1) * m;
      b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, sp * sp - b.vy * b.vy));
    }
  };

  const paddleHit = (b: Ball) => {
    const P = paddleRef.current;
    const G = gameStateRef.current;
    const hw = P.w / 2;
    const off = clamp((b.x - P.x) / (hw + 4), -1, 1);
    const sp = Math.hypot(b.vx, b.vy);
    const a = -Math.PI / 2 + off * 1.0;
    b.vx = Math.sin(a + Math.PI / 2) * sp;
    b.vy = -Math.cos(a + Math.PI / 2) * sp;
    b.y = P.y - b.r - 0.1;
    G.combo = 1;
    P.pulse = 1;
    sfx.current.paddle();
    vib(8);
    ring(b.x, P.y, '#a78bfa', 34);
    burst(b.x, P.y, '#c4b5fd', 6, { speed: 110, size: 3, life: 0.4, up: 60 });
  };

  const stepBall = (b: Ball, h: number) => {
    const P = paddleRef.current;
    const G = gameStateRef.current;
    b.x += b.vx * h;
    b.y += b.vy * h;

    if (b.x < b.r) {
      b.x = b.r;
      b.vx = Math.abs(b.vx);
      sfx.current.wall();
      fixAngle(b);
    } else if (b.x > W - b.r) {
      b.x = W - b.r;
      b.vx = -Math.abs(b.vx);
      sfx.current.wall();
      fixAngle(b);
    }
    if (b.y < TOP + b.r) {
      b.y = TOP + b.r;
      b.vy = Math.abs(b.vy);
      sfx.current.wall();
      fixAngle(b);
    }

    if (b.vy > 0) {
      const hw = P.w / 2;
      if (b.y + b.r >= P.y && b.y < P.y + P.h * 0.9 && b.x > P.x - hw - b.r * 0.5 && b.x < P.x + hw + b.r * 0.5) {
        paddleHit(b);
      }
    }

    const fire = G.fx.F > 0;
    const bricks = bricksRef.current;
    for (let j = 0; j < bricks.length; j++) {
      const br = bricks[j];
      if (!br.alive) continue;
      if (b.x + b.r < br.x || b.x - b.r > br.x + br.w || b.y + b.r < br.y || b.y - b.r > br.y + br.h) continue;
      const cx = clamp(b.x, br.x, br.x + br.w);
      const cy = clamp(b.y, br.y, br.y + br.h);
      let dx = b.x - cx;
      let dy = b.y - cy;
      if (dx * dx + dy * dy >= b.r * b.r) continue;
      if (fire && br.type !== 's') {
        hitBrick(br, 3);
        continue;
      }
      if (dx === 0 && dy === 0) {
        const l = b.x - br.x;
        const r = br.x + br.w - b.x;
        const t = b.y - br.y;
        const bt = br.y + br.h - b.y;
        if (Math.min(l, r) < Math.min(t, bt)) dx = l < r ? -1 : 1;
        else dy = t < bt ? -1 : 1;
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        b.vx = dx < 0 ? -Math.abs(b.vx) : Math.abs(b.vx);
        b.x = dx < 0 ? br.x - b.r - 0.01 : br.x + br.w + b.r + 0.01;
      } else {
        b.vy = dy < 0 ? -Math.abs(b.vy) : Math.abs(b.vy);
        b.y = dy < 0 ? br.y - b.r - 0.01 : br.y + br.h + b.r + 0.01;
      }
      fixAngle(b);
      hitBrick(br, 1);
      break;
    }
  };

  const gameUpdate = (dt: number) => {
    const P = paddleRef.current;
    const G = gameStateRef.current;
    const keys = keysRef.current;
    const timers = timersRef.current;

    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt;
      if (timers[i].t <= 0) {
        const f = timers[i].fn;
        timers.splice(i, 1);
        f();
      }
    }

    const kx =
      (keys.has('ArrowRight') || keys.has('d') || keys.has('D') ? 1 : 0) -
      (keys.has('ArrowLeft') || keys.has('a') || keys.has('A') ? 1 : 0);
    if (kx) P.tx += kx * 640 * dt;
    P.w += (P.bw * (G.fx.W > 0 ? 1.55 : 1) - P.w) * Math.min(1, dt * 10);
    const hw = P.w / 2;
    P.tx = clamp(P.tx, hw, W - hw);
    P.x += (P.tx - P.x) * Math.min(1, dt * 32);
    P.pulse = Math.max(0, P.pulse - dt * 5);
    G.introT = Math.max(0, G.introT - dt);
    G.comboPop = Math.max(0, G.comboPop - dt * 4);
    for (const k in G.fx) {
      if (G.fx[k] > 0) G.fx[k] = Math.max(0, G.fx[k] - dt);
    }
    if (G.banner) G.banner.t += dt;
    decayBrickFlashes(bricksRef.current, dt);

    // Laser
    const bolts = boltsRef.current;
    if (G.mode === 'play' && G.fx.L > 0) {
      G.laserCd -= dt;
      if (G.laserCd <= 0) {
        G.laserCd = 0.3;
        bolts.push({ x: P.x - hw + 8, y: P.y - 6 }, { x: P.x + hw - 8, y: P.y - 6 });
        sfx.current.laser();
      }
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bo = bolts[i];
      bo.y -= 720 * dt;
      let dead = bo.y < TOP;
      if (!dead) {
        for (const br of bricksRef.current) {
          if (br.alive && bo.x > br.x && bo.x < br.x + br.w && bo.y > br.y && bo.y < br.y + br.h) {
            hitBrick(br, 1);
            dead = true;
            break;
          }
        }
      }
      if (dead) bolts.splice(i, 1);
    }

    // Power-ups
    const pups = pupsRef.current;
    for (let i = pups.length - 1; i >= 0; i--) {
      const p = pups[i];
      p.y += p.vy * dt;
      if (p.y + 10 >= P.y && p.y - 10 <= P.y + P.h && Math.abs(p.x - P.x) < hw + 20) {
        applyPower(p.type);
        pups.splice(i, 1);
      } else if (p.y > H + 20) {
        pups.splice(i, 1);
      }
    }

    // Balls
    const balls = ballsRef.current;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.stuck) {
        b.x = P.x;
        b.y = P.y - b.r - 1;
        continue;
      }
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const k = 1 + (curSpeed() / sp - 1) * Math.min(1, dt * 3);
      b.vx *= k;
      b.vy *= k;
      const n = Math.max(1, Math.ceil((sp * dt) / 4));
      const h = dt / n;
      for (let s = 0; s < n; s++) stepBall(b, h);
      b.trail.unshift({ x: b.x, y: b.y });
      if (b.trail.length > 12) b.trail.pop();
      if (G.fx.F > 0 && Math.random() < 0.7) {
        burst(b.x, b.y, Math.random() < 0.5 ? '#fb923c' : '#fde047', 1, {
          speed: 40,
          size: 4,
          life: 0.4,
          g: -120,
        });
      }
      if (b.y > H + 30) balls.splice(i, 1);
    }
    if (G.mode === 'play' && balls.length === 0) loseLife();
  };

  const fxUpdate = (dt: number) => {
    const G = gameStateRef.current;
    const parts = partsRef.current;
    const texts = textsRef.current;
    G.shake *= Math.pow(0.0008, dt);
    if (G.shake < 0.2) G.shake = 0;
    G.flash = Math.max(0, G.flash - dt * 1.6);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) {
        parts[i] = parts[parts.length - 1];
        parts.pop();
        continue;
      }
      if (p.kind !== 'ring') {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life += dt;
      t.y -= 44 * dt;
      if (t.life >= t.max) {
        texts[i] = texts[texts.length - 1];
        texts.pop();
      }
    }
  };

  // Rendering
  const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const heart = (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.45);
    ctx.bezierCurveTo(x - s * 0.9, y - s * 0.1, x - s * 0.45, y - s * 0.75, x, y - s * 0.25);
    ctx.bezierCurveTo(x + s * 0.45, y - s * 0.75, x + s * 0.9, y - s * 0.1, x, y + s * 0.45);
    ctx.closePath();
  };

  const drawBg = (ctx: CanvasRenderingContext2D, dt: number) => {
    const G = gameStateRef.current;
    const T = timeRef.current;
    const hb = G.level * 37 + T * 6;
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'hsl(' + (hb + 250) + ' 70% 9%)');
    g.addColorStop(1, 'hsl(' + (hb + 290) + ' 70% 15%)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 2; i++) {
      const x = W / 2 + Math.sin(T * 0.3 + i * 3) * W * 0.4;
      const y = H * (0.3 + 0.4 * i) + Math.cos(T * 0.25 + i) * 60;
      const h = hb + i * 80 + 120;
      g = ctx.createRadialGradient(x, y, 0, x, y, 300);
      g.addColorStop(0, 'hsla(' + h + ',90%,55%,.20)');
      g.addColorStop(1, 'hsla(' + h + ',90%,55%,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (!settingsRef.current.lowfx) {
      for (const f of floatersRef.current) {
        f.y -= f.vy * dt;
        f.rot += f.vr * dt;
        if (f.y < -40) {
          f.y = H + 40;
          f.x = Math.random() * W;
        }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = 'hsl(' + (f.h + hb) + ' 90% 60%)';
        rr(ctx, -f.s / 2, -f.s / 2, f.s, f.s, f.s * 0.22);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.fillStyle = '#fff';
    for (const s of starsRef.current) {
      s.y += s.z * 14 * dt;
      if (s.y > H) {
        s.y = 0;
        s.x = Math.random() * W;
      }
      ctx.globalAlpha = (0.25 + 0.5 * Math.abs(Math.sin(T * 1.5 + s.tw))) * s.z;
      ctx.fillRect(s.x, s.y, s.z * 2, s.z * 2);
    }
    ctx.globalAlpha = 1;
  };

  const drawWalls = (ctx: CanvasRenderingContext2D) => {
    const G = gameStateRef.current;
    const T = timeRef.current;
    const h = (G.hueBase + T * 30) % 360;
    const g = ctx.createLinearGradient(0, TOP, 0, H);
    g.addColorStop(0, 'hsla(' + h + ',100%,65%,.85)');
    g.addColorStop(1, 'hsla(' + (h + 90) + ',100%,65%,.15)');
    ctx.fillStyle = g;
    ctx.fillRect(0, TOP, 2.5, H - TOP);
    ctx.fillRect(W - 2.5, TOP, 2.5, H - TOP);
  };

  const drawBrick = (ctx: CanvasRenderingContext2D, b: Brick) => {
    const G = gameStateRef.current;
    const T = timeRef.current;
    const t = clamp((G.time - b.t0 - b.delay) / 0.5, 0, 1);
    if (t <= 0) return;
    const e = 1 - Math.pow(1 - t, 3);
    const y = b.y - (1 - e) * 170;
    ctx.globalAlpha = e;
    let sat = 88;
    let lig = 58;
    const hue = b.hue;
    if (b.type === 's') {
      sat = 8;
      lig = 58;
    } else if (b.type === 'e') {
      sat = 100;
      lig = 54;
    }
    lig += b.flash * 32;
    ctx.fillStyle = 'hsl(' + (b.type === 'e' ? 18 : hue) + ' ' + sat + '% ' + Math.min(95, lig) + '%)';
    rr(ctx, b.x, y, b.w, b.h, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    rr(ctx, b.x, y + b.h * 0.55, b.w, b.h * 0.45, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    rr(ctx, b.x + 3, y + 2.5, b.w - 6, b.h * 0.28, 3);
    ctx.fill();
    if (b.type === 'n' && b.max > 1) {
      ctx.lineWidth = b.max >= 3 ? 2.6 : 1.8;
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      rr(ctx, b.x + 1.2, y + 1.2, b.w - 2.4, b.h - 2.4, 4);
      ctx.stroke();
      if (b.hp < b.max) {
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = 'rgba(0,0,0,.5)';
        ctx.beginPath();
        ctx.moveTo(b.x + b.w * 0.3, y);
        ctx.lineTo(b.x + b.w * 0.42, y + b.h * 0.5);
        ctx.lineTo(b.x + b.w * 0.34, y + b.h);
        if (b.hp === 1) {
          ctx.moveTo(b.x + b.w * 0.7, y);
          ctx.lineTo(b.x + b.w * 0.6, y + b.h * 0.55);
          ctx.lineTo(b.x + b.w * 0.68, y + b.h);
        }
        ctx.stroke();
      }
    } else if (b.type === 's') {
      ctx.fillStyle = 'rgba(0,0,0,.4)';
      for (const rx of [7, b.w - 7]) {
        ctx.beginPath();
        ctx.arc(b.x + rx, y + b.h / 2, 2.3, 0, 6.283);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 1.4;
      rr(ctx, b.x + 1, y + 1, b.w - 2, b.h - 2, 4);
      ctx.stroke();
    } else if (b.type === 'e') {
      const pr = 1 + 0.2 * Math.sin(T * 8);
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.beginPath();
      ctx.arc(b.x + b.w / 2, y + b.h / 2, 7 * pr, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 15px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', b.x + b.w / 2, y + b.h / 2 + 1);
    }
    ctx.globalAlpha = 1;
  };

  const drawPaddle = (ctx: CanvasRenderingContext2D, sb: (v: number) => number) => {
    const P = paddleRef.current;
    const G = gameStateRef.current;
    const hw = P.w / 2;
    const sq = P.pulse;
    const h = P.h * (1 + sq * 0.3);
    const y = P.y - (h - P.h) / 2;
    const g = ctx.createLinearGradient(P.x - hw, 0, P.x + hw, 0);
    g.addColorStop(0, '#22d3ee');
    g.addColorStop(0.5, '#a78bfa');
    g.addColorStop(1, '#f472b6');
    ctx.shadowColor = G.fx.L > 0 ? '#f87171' : '#a78bfa';
    ctx.shadowBlur = sb(18 + sq * 14);
    ctx.fillStyle = g;
    rr(ctx, P.x - hw, y, P.w, h, h / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    rr(ctx, P.x - hw + 6, y + 2, P.w - 12, h * 0.3, 3);
    ctx.fill();
    if (G.fx.L > 0) {
      ctx.fillStyle = '#fecaca';
      rr(ctx, P.x - hw + 5, y - 9, 6, 11, 2);
      ctx.fill();
      rr(ctx, P.x + hw - 11, y - 9, 6, 11, 2);
      ctx.fill();
    }
  };

  const drawBall = (ctx: CanvasRenderingContext2D, b: Ball, sb: (v: number) => number) => {
    const G = gameStateRef.current;
    const fire = G.fx.F > 0;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = b.trail.length - 1; i >= 0; i--) {
      const t = b.trail[i];
      const f = i / b.trail.length;
      ctx.fillStyle = fire
        ? 'rgba(255,' + (110 + i * 9) + ',40,' + (1 - f) * 0.35 + ')'
        : 'rgba(110,220,255,' + (1 - f) * 0.35 + ')';
      ctx.beginPath();
      ctx.arc(t.x, t.y, b.r * (1 - f * 0.6), 0, 6.283);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowColor = fire ? '#f97316' : '#67e8f9';
    ctx.shadowBlur = sb(16);
    ctx.fillStyle = fire ? '#fde68a' : '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.283);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = fire ? '#fb923c' : '#a5f3fc';
    ctx.beginPath();
    ctx.arc(b.x + 1.2, b.y + 1.4, b.r * 0.5, 0, 6.283);
    ctx.fill();
  };

  const drawPup = (ctx: CanvasRenderingContext2D, p: PowerUpItem, sb: (v: number) => number) => {
    const T = timeRef.current;
    const w = 40;
    const h = 20;
    const c = PU[p.type].c;
    ctx.save();
    ctx.translate(p.x, p.y + Math.sin(T * 6 + p.wob) * 1.6);
    ctx.shadowColor = c;
    ctx.shadowBlur = sb(14);
    ctx.fillStyle = c;
    rr(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    rr(ctx, -w / 2 + 4, -h / 2 + 2, w - 8, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#0b0b1e';
    ctx.font = '900 13px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(PU[p.type].l, 0, 1);
    ctx.restore();
  };

  const drawParts = (ctx: CanvasRenderingContext2D) => {
    for (const p of partsRef.current) {
      const f = 1 - p.life / p.max;
      ctx.globalAlpha = Math.max(0, f);
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * f + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (p.r1 || 10) * (1 - f), 0, 6.283);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const s = p.size * (0.4 + 0.6 * f);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawTexts = (ctx: CanvasRenderingContext2D) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of textsRef.current) {
      const f = t.life / t.max;
      const pop = f < 0.15 ? 0.6 + (f / 0.15) * 0.5 : 1.1 - 0.1 * Math.min(1, (f - 0.15) * 4);
      ctx.globalAlpha = Math.min(1, (1 - f) * 2);
      ctx.font = '900 ' + t.size * pop + 'px ' + FONT;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.strokeText(t.txt, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.txt, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  };

  const drawHud = (ctx: CanvasRenderingContext2D, dt: number, sb: (v: number) => number) => {
    const G = gameStateRef.current;
    const T = timeRef.current;
    if (G.mode === 'menu') return;
    const g = ctx.createLinearGradient(0, 0, 0, TOP);
    g.addColorStop(0, 'rgba(10,8,40,.92)');
    g.addColorStop(1, 'rgba(10,8,40,.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, TOP);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(0, TOP - 1, W, 1);
    G.disp += (G.score - G.disp) * Math.min(1, dt * 9);
    if (Math.abs(G.score - G.disp) < 1) G.disp = G.score;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.font = '800 11px ' + FONT;
    ctx.fillText('SCORE', 16, 22);
    ctx.fillStyle = '#fff';
    ctx.font = '900 27px ' + FONT;
    ctx.fillText(Math.round(G.disp).toLocaleString(), 16, 50);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.font = '800 11px ' + FONT;
    ctx.fillText('LEVEL', 250, 22);
    ctx.fillStyle = '#67e8f9';
    ctx.font = '900 27px ' + FONT;
    ctx.fillText(String(G.level), 250, 50);

    // Combo
    if (G.combo >= 2 && G.mode === 'play') {
      const s = 1 + G.comboPop * 0.35;
      ctx.save();
      ctx.translate(16, TOP + 24);
      ctx.scale(s, s);
      ctx.textAlign = 'left';
      ctx.font = '900 26px ' + FONT;
      ctx.fillStyle = 'hsl(' + (40 - G.combo * 4) + ' 100% 60%)';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.strokeText('x' + G.combo + ' COMBO', 0, 0);
      ctx.fillText('x' + G.combo + ' COMBO', 0, 0);
      ctx.restore();
    }

    // Power-up timers
    let i = 0;
    ctx.textBaseline = 'middle';
    for (const k of ['W', 'S', 'F', 'L'] as PowerType[]) {
      if (G.fx[k] <= 0) continue;
      const x = 14 + i * 64;
      const y = H - 30;
      const d = PU[k].d || 10;
      const f = G.fx[k] / d;
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      rr(ctx, x, y - 8, 56, 16, 8);
      ctx.fill();
      ctx.fillStyle = PU[k].c;
      ctx.globalAlpha = f < 0.25 && Math.sin(T * 18) > 0 ? 0.45 : 1;
      rr(ctx, x, y - 8, Math.max(16, 56 * f), 16, 8);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0b1e';
      ctx.font = '900 11px ' + FONT;
      ctx.textAlign = 'left';
      ctx.fillText(k, x + 6, y + 1);
      i++;
    }

    // Lives
    const maxL = Math.max(G.diff.lives, G.lives);
    for (let l = 0; l < maxL; l++) {
      const x = W - 18 - l * 22;
      ctx.fillStyle = l < G.lives ? '#fb7185' : 'rgba(255,255,255,.15)';
      if (l < G.lives) {
        ctx.shadowColor = '#fb7185';
        ctx.shadowBlur = sb(8);
      }
      heart(ctx, x, H - 28, 9);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  };

  const drawOverlays = (ctx: CanvasRenderingContext2D) => {
    const G = gameStateRef.current;
    const T = timeRef.current;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (G.introT > 0 && (G.mode === 'ready' || G.mode === 'play')) {
      const f = G.introT / 2;
      const a = f > 0.8 ? (1 - f) / 0.2 : Math.min(1, f * 2.2);
      const s = 1 + (1 - a) * 0.4;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(W / 2, H * 0.56);
      ctx.scale(s, s);
      ctx.font = '900 54px ' + FONT;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.strokeText('LEVEL ' + G.level, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillText('LEVEL ' + G.level, 0, 0);
      ctx.restore();
    }
    if (G.mode === 'ready') {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(T * 5);
      ctx.fillStyle = '#fff';
      ctx.font = '800 18px ' + FONT;
      ctx.fillText(isCoarse ? 'TAP TO LAUNCH' : 'CLICK OR PRESS SPACE TO LAUNCH', W / 2, H - 140);
      if (G.firstHint && G.level === 1) {
        ctx.globalAlpha = 0.65;
        ctx.font = '700 13px ' + FONT;
        ctx.fillText(
          isCoarse ? 'Drag anywhere to move the paddle' : 'Move mouse or use \u2190 \u2192 keys',
          W / 2,
          H - 116
        );
      }
      ctx.globalAlpha = 1;
    }
    if (G.mode === 'clear' && G.banner) {
      const t = G.banner.t;
      const a = Math.min(1, t * 4);
      const s = 0.6 + 0.4 * Math.min(1, t * 5) + Math.sin(Math.min(t * 6, 3.14)) * 0.12;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(W / 2, H * 0.45);
      ctx.scale(s, s);
      ctx.font = '900 44px ' + FONT;
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.strokeText(G.banner.text, 0, 0);
      const g = ctx.createLinearGradient(-150, 0, 150, 0);
      g.addColorStop(0, '#22d3ee');
      g.addColorStop(0.5, '#fde047');
      g.addColorStop(1, '#f472b6');
      ctx.fillStyle = g;
      ctx.fillText(G.banner.text, 0, 0);
      ctx.font = '800 20px ' + FONT;
      ctx.fillStyle = '#fff';
      ctx.fillText(G.banner.sub, 0, 40);
      ctx.restore();
    }
  };

  const render = (dt: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const scale = scaleRef.current;
    const sb = (v: number) => v * scale;
    const G = gameStateRef.current;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawBg(ctx, dt);
    const inGame = G.mode !== 'menu';
    const sh = settingsRef.current.shake && G.shake > 0 ? G.shake : 0;
    ctx.save();
    if (sh) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    if (inGame) {
      drawWalls(ctx);
      for (const b of bricksRef.current) {
        if (b.alive) drawBrick(ctx, b);
      }
      for (const p of pupsRef.current) {
        drawPup(ctx, p, sb);
      }
      if (boltsRef.current.length) {
        ctx.fillStyle = '#fecaca';
        ctx.shadowColor = '#f87171';
        ctx.shadowBlur = sb(10);
        for (const b of boltsRef.current) {
          rr(ctx, b.x - 1.5, b.y - 8, 3, 14, 1.5);
          ctx.fill();
        }
        ctx.shadowBlur = 0;
      }
      if (G.mode !== 'clear' && G.mode !== 'over') {
        drawPaddle(ctx, sb);
      }
      for (const b of ballsRef.current) {
        drawBall(ctx, b, sb);
      }
    }
    drawParts(ctx);
    drawTexts(ctx);
    ctx.restore();
    if (G.flash > 0) {
      ctx.globalAlpha = G.flash * 0.6;
      ctx.fillStyle = G.flashCol;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    drawHud(ctx, dt, sb);
    drawOverlays(ctx);
  };

  // Flow actions
  const startGame = useCallback(() => {
    audio();
    if (gameStateRef.current.mode !== 'menu' && gameStateRef.current.mode !== 'over') {
      commitBest();
    }
    const d = DIFF[settingsRef.current.diff] || DIFF.normal;
    clearAll();
    const G = gameStateRef.current;
    G.diff = d;
    G.score = 0;
    G.disp = 0;
    G.level = 1;
    G.lives = d.lives;
    G.combo = 1;
    G.newBest = false;
    G.shake = 0;
    G.flash = 0;
    G.firstHint = true;
    G.time = 0;
    resetFx();
    const P = paddleRef.current;
    P.bw = d.paddle;
    P.w = d.paddle;
    P.x = P.tx = W / 2;
    buildLevel(1);
    onGameStart?.();
    readyBall();
    showScreen(null);
    onScoreUpdate?.(0);
  }, [audio, commitBest, clearAll, resetFx, buildLevel, readyBall, showScreen, onScoreUpdate, onGameStart]);

  const goMenu = useCallback(() => {
    commitBest();
    clearAll();
    setMode('menu');
    showScreen('menu');
    onMenu?.();
  }, [commitBest, clearAll, setMode, showScreen, onMenu]);

  const pause = useCallback(() => {
    const G = gameStateRef.current;
    if (G.mode === 'play' || G.mode === 'ready' || G.mode === 'clear') {
      G.prev = G.mode;
      setMode('pause');
      showScreen('pause');
      keysRef.current.clear();
      onPause?.();
    }
  }, [setMode, showScreen, onPause]);

  const resume = useCallback(() => {
    const G = gameStateRef.current;
    if (G.mode === 'pause') {
      setMode(G.prev);
      showScreen(null);
      onResume?.();
    }
  }, [setMode, showScreen, onResume]);

  const toggleFs = useCallback(() => {
    const el = containerRef.current || document.documentElement;
    try {
      if (!document.fullscreenElement && !(document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement) {
        if (el.requestFullscreen) {
          el.requestFullscreen();
        } else if ((el as unknown as { webkitRequestFullscreen?: () => void }).webkitRequestFullscreen) {
          (el as unknown as { webkitRequestFullscreen: () => void }).webkitRequestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen();
        } else if ((document as unknown as { webkitExitFullscreen?: () => void }).webkitExitFullscreen) {
          (document as unknown as { webkitExitFullscreen: () => void }).webkitExitFullscreen();
        }
      }
    } catch {}
  }, []);

  const updateSetting = useCallback(
    (key: 'sound' | 'vib' | 'shake' | 'lowfx', val: boolean) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: val };
        saveRef.current.set = next;
        settingsRef.current = next;
        persist();
        if (key === 'vib' && val) vib(20);
        if (key === 'sound' && val) {
          audio();
          sfx.current.power();
        }
        return next;
      });
    },
    [persist, vib, audio]
  );

  const handleDiff = useCallback(
    (diff: DifficultyLevel) => {
      setSettings((prev) => {
        const next = { ...prev, diff };
        saveRef.current.set = next;
        settingsRef.current = next;
        persist();
        return next;
      });
    },
    [persist]
  );

  const act = useCallback(
    (action: string, val?: string) => {
      audio();
      switch (action) {
        case 'play':
        case 'restart':
          startGame();
          break;
        case 'help':
        case 'settings':
          setFromRef.current = currentScreenRef.current;
          showScreen(action === 'help' ? 'help' : 'settings');
          break;
        case 'back':
          showScreen(setFromRef.current || 'menu');
          break;
        case 'resume':
          resume();
          break;
        case 'menu':
          goMenu();
          break;
        case 'pause':
          if (gameStateRef.current.mode === 'pause') {
            resume();
          } else {
            pause();
          }
          break;
        case 'sound': {
          const nextVal = !settingsRef.current.sound;
          updateSetting('sound', nextVal);
          break;
        }
        case 'fs':
          toggleFs();
          break;
        case 'diff':
          if (val === 'easy' || val === 'normal' || val === 'hard') {
            handleDiff(val);
          }
          break;
      }
    },
    [audio, startGame, showScreen, resume, goMenu, pause, updateSetting, toggleFs, handleDiff]
  );

  // Resize handler
  const resize = useCallback(() => {
    const container = containerRef.current;
    const game = gameRef.current;
    const cv = canvasRef.current;
    if (!game || !cv) return;

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const isFs = typeof document !== 'undefined' && !!(
      document.fullscreenElement ||
      (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
    );
    const isMobile = checkIsMobile();
    const isPort = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;

    const vw = isFs ? window.innerWidth : container?.clientWidth || (vv ? vv.width : window.innerWidth);
    let vh = isFs ? window.innerHeight : container?.clientHeight || (vv ? vv.height : window.innerHeight);

    if (!vh || vh < 300) {
      vh = window.innerHeight;
    }

    // On mobile portrait, account for top ad banner height so game does not overlap or push off screen
    let availableH = vh;
    if (isMobile && isPort && vh >= 480) {
      const topAdEl = mobileAdRef.current;
      const adHeight = topAdEl ? topAdEl.offsetHeight : 65;
      availableH = Math.max(280, vh - adHeight - 8);
    }

    const w = Math.floor(Math.min(vw, availableH * (W / H)));
    const h = Math.floor(w * (H / W));

    game.style.width = w + 'px';
    game.style.height = h + 'px';
    game.style.borderRadius = (w >= vw - 2 ? 0 : Math.round((14 * w) / W)) + 'px';

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    scaleRef.current = cv.width / W;

    const uVal = w / W + 'px';
    game.style.setProperty('--u', uVal);
    if (container) {
      container.style.setProperty('--u', uVal);
    }
  }, []);

  // Sync external pause prop if provided
  useEffect(() => {
    if (isPaused === undefined) return;
    if (isPaused && gameStateRef.current.mode !== 'pause') {
      pause();
    } else if (!isPaused && gameStateRef.current.mode === 'pause') {
      resume();
    }
  }, [isPaused, pause, resume]);

  // Keep a single frame loop alive across score and HUD updates.
  const advanceFrame = useEffectEvent((dt: number) => {
    timeRef.current += dt;
    const state = gameStateRef.current;
    if (state.mode !== 'pause') {
      state.time += dt;
      if (state.mode === 'ready' || state.mode === 'play' || state.mode === 'clear') gameUpdate(dt);
      fxUpdate(dt);
    }
    render(dt);
  });
  useEffect(() => {
    let last = performance.now();
    const frame = (ts: number) => {
      advanceFrame(Math.min(0.033, Math.max(0, (ts - last) / 1000)));
      last = ts;
      rafId = requestAnimationFrame(frame);
    };
    let rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Window resize & layout lifecycle listeners
  useEffect(() => {
    const updateMetrics = () => {
      const isFs = typeof document !== 'undefined' && !!(
        document.fullscreenElement ||
        (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
      );
      const mobile = checkIsMobile();
      const port = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;

      setIsFullscreen(isFs);
      setIsMobileView(mobile);
      setIsPortrait(port);

      if (isFs && !mobile) {
        const gameW = window.innerHeight * (W / H);
        const remainingW = window.innerWidth - gameW;
        setShowPcSideAds(remainingW >= 340);
      } else {
        setShowPcSideAds(false);
      }
    };

    updateMetrics();
    resize();

    const handleResize = () => {
      updateMetrics();
      resize();
    };

    const handleOrientation = () => {
      updateMetrics();
      setTimeout(() => {
        updateMetrics();
        resize();
      }, 150);
    };

    const handleFsChange = () => {
      updateMetrics();
      setTimeout(() => {
        updateMetrics();
        resize();
      }, 100);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientation);
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleResize);
    }

    const resizeObserver = new ResizeObserver(() => {
      updateMetrics();
      resize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }
    if (mobileAdRef.current) {
      resizeObserver.observe(mobileAdRef.current);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientation);
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleResize);
      }
      resizeObserver.disconnect();
    };
  }, [resize]);

  // Pointer & controls setup
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;

    const ptr = { down: false, sx: 0, sy: 0, st: 0, moved: 0, off: 0, touch: false };

    const gx = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * W;
    };

    const handlePointerDown = (e: PointerEvent) => {
      audio();
      ptr.down = true;
      ptr.sx = e.clientX;
      ptr.sy = e.clientY;
      ptr.st = performance.now();
      ptr.moved = 0;
      ptr.touch = e.pointerType !== 'mouse';
      const P = paddleRef.current;
      ptr.off = ptr.touch ? P.tx - gx(e) : 0;
      if (!ptr.touch) P.tx = gx(e);
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {}
      e.preventDefault();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (ptr.down) {
        ptr.moved = Math.max(ptr.moved, Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy));
      }
      const G = gameStateRef.current;
      if (G.mode !== 'ready' && G.mode !== 'play') return;
      if (!ptr.touch || ptr.down) {
        paddleRef.current.tx = gx(e) + (ptr.down && ptr.touch ? ptr.off : 0);
      }
    };

    const handlePointerUp = () => {
      if (ptr.down && ptr.moved < 14 && performance.now() - ptr.st < 450 && gameStateRef.current.mode === 'ready') {
        launch();
      }
      ptr.down = false;
    };

    const handlePointerCancel = () => {
      ptr.down = false;
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    cv.addEventListener('pointerdown', handlePointerDown, { passive: false });
    cv.addEventListener('pointermove', handlePointerMove, { passive: true });
    cv.addEventListener('pointerup', handlePointerUp, { passive: true });
    cv.addEventListener('pointercancel', handlePointerCancel, { passive: true });
    cv.addEventListener('contextmenu', handleContextMenu);

    return () => {
      cv.removeEventListener('pointerdown', handlePointerDown);
      cv.removeEventListener('pointermove', handlePointerMove);
      cv.removeEventListener('pointerup', handlePointerUp);
      cv.removeEventListener('pointercancel', handlePointerCancel);
      cv.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [audio, launch]);

  // Keyboard controls & document events
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if ((k === ' ' || k === 'Enter') && e.target instanceof Element && e.target.closest('button, a, input, select')) return;
      keysRef.current.add(k);
      audio();
      if (k === ' ' || k === 'Enter') {
        if (gameStateRef.current.mode === 'ready') launch();
        else if (gameStateRef.current.mode === 'menu' && currentScreenRef.current === 'menu') startGame();
      }
      if (k === 'p' || k === 'P' || k === 'Escape') {
        if (gameStateRef.current.mode === 'pause') {
          resume();
        } else {
          pause();
        }
      }
      if (k === 'm' || k === 'M') act('sound');
      if (k === 'f' || k === 'F') toggleFs();
      if (k === ' ' || k.startsWith('Arrow')) e.preventDefault();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key);
    };

    const handleBlur = () => {
      keysRef.current.clear();
      pause();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) pause();
    };

    const handlePageHide = () => {
      commitBest();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [audio, launch, startGame, resume, pause, act, toggleFs, commitBest]);

  // Cleanup on unmount
  useEffect(() => {
    const timeouts = activeTimeouts.current;
    return () => {
      timeouts.forEach(clearTimeout);
      commitBest();
      if (audioCtxRef.current) {
        try {
          audioCtxRef.current.close();
        } catch {}
        audioCtxRef.current = null;
      }
    };
  }, [commitBest]);

  const showMobileHorizontalAd = isMobileView && isPortrait && typeof window !== 'undefined' && window.innerHeight >= 480;
  const showPcVerticalAds = !isMobileView && isFullscreen && showPcSideAds;

  return (
    <div
      ref={containerRef}
      className={`bs-root ${isMobileView ? 'is-mobile-view' : ''} ${isFullscreen ? 'is-fullscreen' : ''}`}
      style={
        {
          '--u': '1px',
        } as React.CSSProperties
      }
    >
      <style>{`
        .bs-root {
          position: relative;
          width: 100%;
          height: 100%;
          min-height: 580px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background: radial-gradient(120% 80% at 50% 0%, #1b0f45 0%, #07061c 62%);
          color: #fff;
          font-family: "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif;
          user-select: none;
          -webkit-user-select: none;
          touch-action: none;
          overflow: hidden;
          box-sizing: border-box;
          border-radius: 1rem;
        }

        .bs-root * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .bs-root:fullscreen,
        .bs-root:-webkit-full-screen {
          width: 100vw !important;
          height: 100vh !important;
          min-height: 100vh !important;
          border-radius: 0 !important;
        }

        .bs-root.is-mobile-view {
          min-height: 0 !important;
          justify-content: center;
          padding-top: max(4px, env(safe-area-inset-top, 0px));
          padding-bottom: max(4px, env(safe-area-inset-bottom, 0px));
        }

        .bs-ad-container {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          width: 100%;
        }

        .bs-ad-label {
          display: block;
          font-size: 8px;
          color: rgba(255, 255, 255, 0.35);
          text-transform: uppercase;
          letter-spacing: 1.5px;
          margin-bottom: 2px;
          text-align: center;
          font-weight: 700;
          pointer-events: none;
        }

        .bs-mobile-ad-bar {
          width: 100%;
          max-width: 450px;
          min-height: 50px;
          max-height: 85px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          margin: 0 auto 4px auto;
          flex-shrink: 0;
          z-index: 10;
          box-sizing: border-box;
          padding: 0 4px;
        }

        .bs-mobile-ad-bar .bs-ad-container {
          height: 100%;
          max-height: 80px;
        }

        .bs-mobile-ad-bar ins.adsbygoogle {
          min-height: 50px;
          max-height: 75px;
        }

        .bs-stage {
          position: relative;
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          flex: 1 1 auto;
          overflow: hidden;
        }

        .bs-pc-gutter {
          flex: 1 1 0;
          height: 100%;
          max-width: 300px;
          min-width: 160px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
          padding: 12px;
          z-index: 10;
          overflow: hidden;
        }

        .bs-pc-gutter .bs-ad-container {
          width: 100%;
          max-width: 250px;
          height: min(600px, 85vh);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .bs-pc-gutter ins.adsbygoogle {
          width: 100% !important;
          height: 100% !important;
          min-height: 400px;
        }

        .bs-pc-gutter-left {
          margin-right: auto;
        }

        .bs-pc-gutter-right {
          margin-left: auto;
        }

        .bs-root #game {
          position: relative;
          overflow: hidden;
          box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 20px 80px rgba(120,60,255,.35);
        }

        .bs-root #cv {
          display: block;
          width: 100%;
          height: 100%;
          touch-action: none;
        }

        .bs-root #game[data-mode=play] #cv {
          cursor: none;
        }

        .bs-root button {
          font-family: inherit;
          color: inherit;
        }

        .bs-root button:focus-visible {
          outline: 2px solid #67e8f9;
          outline-offset: 2px;
        }

        /* HUD buttons */
        .bs-root #hud {
          position: absolute;
          top: calc(var(--u) * 13);
          right: calc(var(--u) * 10);
          display: flex;
          gap: calc(var(--u) * 6);
          z-index: 3;
        }

        .bs-root .ib {
          width: calc(var(--u) * 36);
          height: calc(var(--u) * 36);
          border-radius: calc(var(--u) * 11);
          border: 1px solid rgba(255,255,255,.18);
          background: rgba(255,255,255,.08);
          display: grid;
          place-items: center;
          cursor: pointer;
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          transition: transform .15s, background .2s;
        }

        .bs-root .ib:hover {
          background: rgba(255,255,255,.18);
        }

        .bs-root .ib:active {
          transform: scale(.88);
        }

        .bs-root .ib svg {
          width: 55%;
          height: 55%;
          fill: none;
          stroke: currentColor;
          stroke-width: 2.2;
          stroke-linecap: round;
          stroke-linejoin: round;
        }

        .bs-root #game[data-mode=menu] #bPause,
        .bs-root #game[data-mode=over] #bPause {
          display: none;
        }

        .bs-root #bSound.off .on-i {
          display: none;
        }

        .bs-root #bSound:not(.off) .off-i {
          display: none;
        }

        .bs-root #bSound.off {
          opacity: .7;
        }

        /* Screens */
        .bs-root .screen {
          position: absolute;
          inset: 0;
          display: none;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          background: rgba(6,5,26,.55);
          backdrop-filter: blur(calc(var(--u) * 5));
          -webkit-backdrop-filter: blur(calc(var(--u) * 5));
          z-index: 4;
          padding: calc(var(--u) * 20);
          text-align: center;
        }

        .bs-root .screen.on {
          display: flex;
          animation: bsFade .25s ease;
        }

        .bs-root .screen > * {
          animation: bsPop .5s cubic-bezier(.2,1.3,.4,1) both;
        }

        .bs-root .screen > *:nth-child(2) { animation-delay: .05s; }
        .bs-root .screen > *:nth-child(3) { animation-delay: .1s; }
        .bs-root .screen > *:nth-child(4) { animation-delay: .15s; }
        .bs-root .screen > *:nth-child(5) { animation-delay: .2s; }
        .bs-root .screen > *:nth-child(6) { animation-delay: .25s; }

        @keyframes bsFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes bsPop {
          from {
            opacity: 0;
            transform: translateY(calc(var(--u) * 22)) scale(.92);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }

        @keyframes bsFlow {
          to { background-position: 300% 0; }
        }

        @keyframes bsBob {
          50% { transform: translateY(calc(var(--u) * -9)); }
        }

        @keyframes bsGlow {
          50% { box-shadow: 0 calc(var(--u) * 6) calc(var(--u) * 34) rgba(236,72,153,.75); }
        }

        .bs-root .logo {
          font-weight: 900;
          line-height: .92;
          letter-spacing: calc(var(--u) * 2);
          font-size: calc(var(--u) * 72);
          background: linear-gradient(90deg, #22d3ee, #a78bfa, #f472b6, #fbbf24, #22d3ee);
          background-size: 300% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: bsFlow 5s linear infinite, bsPop .5s both;
          filter: drop-shadow(0 calc(var(--u) * 4) calc(var(--u) * 18) rgba(167,139,250,.55));
        }

        .bs-root .bricks {
          display: flex;
          gap: calc(var(--u) * 6);
          margin: calc(var(--u) * 16) 0 calc(var(--u) * 14);
        }

        .bs-root .bricks i {
          display: block;
          width: calc(var(--u) * 30);
          height: calc(var(--u) * 14);
          border-radius: calc(var(--u) * 4);
          background: hsl(var(--h) 90% 60%);
          box-shadow: 0 0 calc(var(--u) * 14) hsl(var(--h) 90% 60% / .75);
          animation: bsBob 1.5s ease-in-out infinite;
          animation-delay: calc(var(--i) * .12s);
        }

        .bs-root .best {
          font-size: calc(var(--u) * 14);
          letter-spacing: calc(var(--u) * 3);
          opacity: .75;
          margin-bottom: calc(var(--u) * 14);
          font-weight: 700;
        }

        .bs-root .best b {
          font-size: calc(var(--u) * 18);
          color: #fbbf24;
          letter-spacing: calc(var(--u) * 1);
        }

        .bs-root .btn {
          display: inline-block;
          border: 0;
          cursor: pointer;
          font-weight: 900;
          font-size: calc(var(--u) * 21);
          letter-spacing: calc(var(--u) * 2);
          padding: calc(var(--u) * 13) calc(var(--u) * 44);
          border-radius: calc(var(--u) * 40);
          background: linear-gradient(135deg, #22d3ee, #a855f7 50%, #ec4899);
          background-size: 200% 200%;
          box-shadow: 0 calc(var(--u) * 6) calc(var(--u) * 24) rgba(168,85,247,.55);
          text-shadow: 0 1px 2px rgba(0,0,0,.3);
          transition: transform .15s, filter .2s;
          animation: bsGlow 2.2s ease-in-out infinite;
        }

        .bs-root .btn:hover {
          filter: brightness(1.15);
          transform: translateY(calc(var(--u) * -2));
        }

        .bs-root .btn:active {
          transform: scale(.95);
        }

        .bs-root .btn.ghost {
          background: rgba(255,255,255,.09);
          border: 1px solid rgba(255,255,255,.22);
          box-shadow: none;
          animation: none;
          font-weight: 800;
        }

        .bs-root .btn.sm {
          font-size: calc(var(--u) * 14);
          padding: calc(var(--u) * 10) calc(var(--u) * 18);
          letter-spacing: calc(var(--u) * 1);
        }

        .bs-root .btn.block {
          display: block;
          width: 100%;
          margin-top: calc(var(--u) * 10);
        }

        .bs-root .row2 {
          display: flex;
          gap: calc(var(--u) * 10);
          margin-top: calc(var(--u) * 14);
        }

        .bs-root .seg {
          display: flex;
          background: rgba(255,255,255,.08);
          border: 1px solid rgba(255,255,255,.14);
          border-radius: calc(var(--u) * 30);
          padding: calc(var(--u) * 4);
          margin-bottom: calc(var(--u) * 16);
        }

        .bs-root .seg button {
          border: 0;
          background: none;
          font-weight: 800;
          font-size: calc(var(--u) * 13);
          letter-spacing: calc(var(--u) * 1);
          padding: calc(var(--u) * 8) calc(var(--u) * 16);
          border-radius: calc(var(--u) * 26);
          cursor: pointer;
          opacity: .7;
          transition: all .2s;
        }

        .bs-root .seg button.on {
          background: linear-gradient(135deg, #22d3ee, #a855f7);
          opacity: 1;
          box-shadow: 0 2px 12px rgba(34,211,238,.4);
        }

        .bs-root .card {
          width: min(100%, calc(var(--u) * 360));
          background: linear-gradient(160deg, rgba(40,24,96,.92), rgba(14,10,44,.94));
          border: 1px solid rgba(255,255,255,.16);
          border-radius: calc(var(--u) * 22);
          padding: calc(var(--u) * 22);
          box-shadow: 0 calc(var(--u) * 20) calc(var(--u) * 70) rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.12);
        }

        .bs-root .card h2 {
          font-size: calc(var(--u) * 28);
          font-weight: 900;
          letter-spacing: calc(var(--u) * 2);
          margin-bottom: calc(var(--u) * 12);
          background: linear-gradient(90deg, #22d3ee, #f472b6);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }

        .bs-root .card p,
        .bs-root .card li {
          font-size: calc(var(--u) * 14);
          line-height: 1.5;
          opacity: .9;
        }

        .bs-root .card ul {
          list-style: none;
          text-align: left;
          margin: calc(var(--u) * 6) 0;
        }

        .bs-root .card li {
          display: flex;
          align-items: center;
          gap: calc(var(--u) * 10);
          padding: calc(var(--u) * 5) 0;
        }

        .bs-root .card li b {
          flex: none;
          display: grid;
          place-items: center;
          width: calc(var(--u) * 30);
          height: calc(var(--u) * 20);
          border-radius: calc(var(--u) * 10);
          background: var(--c);
          color: #0b0b1e;
          font-size: calc(var(--u) * 12);
          font-weight: 900;
          box-shadow: 0 0 calc(var(--u) * 10) var(--c);
        }

        .bs-root .card hr {
          border: 0;
          border-top: 1px solid rgba(255,255,255,.12);
          margin: calc(var(--u) * 10) 0;
        }

        .bs-root .row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: calc(var(--u) * 11) 0;
          border-bottom: 1px solid rgba(255,255,255,.09);
          font-size: calc(var(--u) * 15);
          font-weight: 700;
          cursor: pointer;
          text-align: left;
        }

        .bs-root .row small {
          display: block;
          font-weight: 400;
          opacity: .6;
          font-size: calc(var(--u) * 11);
          margin-top: 2px;
        }

        .bs-root .row input {
          display: none;
        }

        .bs-root .row i {
          flex: none;
          position: relative;
          width: calc(var(--u) * 46);
          height: calc(var(--u) * 26);
          border-radius: calc(var(--u) * 13);
          background: #3a3560;
          transition: background .25s;
        }

        .bs-root .row i::after {
          content: "";
          position: absolute;
          top: calc(var(--u) * 3);
          left: calc(var(--u) * 3);
          width: calc(var(--u) * 20);
          height: calc(var(--u) * 20);
          border-radius: 50%;
          background: #fff;
          transition: transform .25s cubic-bezier(.3,1.5,.5,1);
        }

        .bs-root .row input:checked + i {
          background: linear-gradient(135deg, #22d3ee, #a855f7);
        }

        .bs-root .row input:checked + i::after {
          transform: translateX(calc(var(--u) * 20));
        }

        .bs-root .stat {
          display: flex;
          justify-content: space-around;
          margin: calc(var(--u) * 10) 0 calc(var(--u) * 6);
        }

        .bs-root .stat div {
          font-size: calc(var(--u) * 11);
          letter-spacing: calc(var(--u) * 2);
          opacity: .9;
        }

        .bs-root .stat b {
          display: block;
          font-size: calc(var(--u) * 24);
          letter-spacing: 0;
          margin-top: 2px;
        }

        .bs-root .bigscore {
          font-size: calc(var(--u) * 52);
          font-weight: 900;
          line-height: 1.1;
          color: #fde68a;
          text-shadow: 0 0 calc(var(--u) * 24) rgba(251,191,36,.6);
        }

        .bs-root .badge {
          display: inline-block;
          margin: calc(var(--u) * 4) 0 calc(var(--u) * 6);
          padding: calc(var(--u) * 4) calc(var(--u) * 14);
          border-radius: calc(var(--u) * 20);
          background: linear-gradient(90deg, #f59e0b, #ec4899);
          font-weight: 900;
          font-size: calc(var(--u) * 13);
          letter-spacing: calc(var(--u) * 2);
          animation: bsBob 1s ease-in-out infinite;
        }

        .bs-root .badge[hidden] {
          display: none;
        }

        @media (prefers-reduced-motion: reduce) {
          .bs-root .bricks i,
          .bs-root .badge,
          .bs-root .btn,
          .bs-root .logo {
            animation: none;
          }
        }
      `}</style>

      {/* TOP MOBILE HORIZONTAL AD (Mobile view only) */}
      {showMobileHorizontalAd && (
        <header className="bs-mobile-ad-bar" ref={mobileAdRef} aria-label="Advertisement">
          <AdSenseUnit
            key="mobile-top-ad"
            slot="8886277242"
            format="auto"
            responsive={true}
            className="bs-mobile-ad"
            label="Advertisement"
          />
        </header>
      )}

      {/* GAME STAGE (Game canvas centered, optional vertical ads flanking in PC fullscreen) */}
      <div className="bs-stage">
        {/* LEFT VERTICAL AD (PC fullscreen only) */}
        {showPcVerticalAds && (
          <aside className="bs-pc-gutter bs-pc-gutter-left" aria-label="Advertisement">
            <AdSenseUnit
              key="pc-side-ad-left"
              slot="6114829581"
              format="auto"
              responsive={true}
              className="bs-vertical-ad"
              label="Advertisement"
            />
          </aside>
        )}

        <div id="game" ref={gameRef} data-mode={modeState}>
        <canvas id="cv" ref={canvasRef} aria-label="Block Smash game" />

        <div id="hud">
          <button
            type="button"
            className="ib"
            id="bPause"
            onClick={() => act('pause')}
            aria-label="Pause"
          >
            <svg viewBox="0 0 24 24">
              <path d="M8 5v14M16 5v14" />
            </svg>
          </button>
          <button
            type="button"
            className={`ib ${!settings.sound ? 'off' : ''}`}
            id="bSound"
            onClick={() => act('sound')}
            aria-label="Toggle sound"
          >
            <svg className="on-i" viewBox="0 0 24 24">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              <path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" />
            </svg>
            <svg className="off-i" viewBox="0 0 24 24">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              <path d="M17 9l5 6M22 9l-5 6" />
            </svg>
          </button>
          {canFullscreen && (
            <button
              type="button"
              className="ib"
              id="bFs"
              onClick={() => act('fs')}
              aria-label="Fullscreen"
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            </button>
          )}
        </div>

        {/* MENU SCREEN */}
        <section className={`screen ${screen === 'menu' ? 'on' : ''}`} id="sMenu">
          <h1 className="logo">
            BLOCK
            <br />
            SMASH
          </h1>
          <div className="bricks" aria-hidden="true">
            <i style={{ '--h': 0, '--i': 0 } as React.CSSProperties} />
            <i style={{ '--h': 35, '--i': 1 } as React.CSSProperties} />
            <i style={{ '--h': 60, '--i': 2 } as React.CSSProperties} />
            <i style={{ '--h': 140, '--i': 3 } as React.CSSProperties} />
            <i style={{ '--h': 190, '--i': 4 } as React.CSSProperties} />
            <i style={{ '--h': 260, '--i': 5 } as React.CSSProperties} />
            <i style={{ '--h': 315, '--i': 6 } as React.CSSProperties} />
          </div>
          <div className="best">
            BEST <b id="mBest">{bestScore.toLocaleString()}</b>
          </div>
          <div className="seg" role="group" aria-label="Difficulty">
            <button
              type="button"
              className={settings.diff === 'easy' ? 'on' : ''}
              onClick={() => act('diff', 'easy')}
            >
              EASY
            </button>
            <button
              type="button"
              className={settings.diff === 'normal' ? 'on' : ''}
              onClick={() => act('diff', 'normal')}
            >
              NORMAL
            </button>
            <button
              type="button"
              className={settings.diff === 'hard' ? 'on' : ''}
              onClick={() => act('diff', 'hard')}
            >
              HARD
            </button>
          </div>
          <button type="button" className="btn" onClick={() => act('play')}>
            PLAY
          </button>
          <div className="row2">
            <button type="button" className="btn ghost sm" onClick={() => act('help')}>
              How to play
            </button>
            <button type="button" className="btn ghost sm" onClick={() => act('settings')}>
              Settings
            </button>
          </div>
        </section>

        {/* HELP SCREEN */}
        <section className={`screen ${screen === 'help' ? 'on' : ''}`} id="sHelp">
          <div className="card">
            <h2>HOW TO PLAY</h2>
            <p id="helpCtl">
              {isCoarse
                ? 'Drag anywhere to move the paddle. Tap to launch the ball.'
                : 'Move the mouse (or use \u2190 \u2192 / A D) to steer. Click or press Space to launch. P pauses.'}
            </p>
            <hr />
            <ul>
              <li>
                <b style={{ '--c': '#22d3ee' } as React.CSSProperties}>W</b>Wide paddle
              </li>
              <li>
                <b style={{ '--c': '#e879f9' } as React.CSSProperties}>M</b>Multi-ball
              </li>
              <li>
                <b style={{ '--c': '#60a5fa' } as React.CSSProperties}>S</b>Slow motion
              </li>
              <li>
                <b style={{ '--c': '#fb923c' } as React.CSSProperties}>F</b>Fireball – burns through blocks
              </li>
              <li>
                <b style={{ '--c': '#f87171' } as React.CSSProperties}>L</b>Auto-firing lasers
              </li>
              <li>
                <b style={{ '--c': '#fb7185' } as React.CSSProperties}>♥</b>Extra life
              </li>
            </ul>
            <p>
              Chain blocks without touching the paddle to build a combo multiplier. Explosive blocks{' '}
              <b style={{ color: '#fb923c' }}>!</b> blow up their neighbours; steel blocks can't be broken by the ball.
            </p>
            <button type="button" className="btn block" onClick={() => act('back')}>
              GOT IT
            </button>
          </div>
        </section>

        {/* SETTINGS SCREEN */}
        <section className={`screen ${screen === 'settings' ? 'on' : ''}`} id="sSet">
          <div className="card">
            <h2>SETTINGS</h2>
            <label className="row">
              <span>Sound effects</span>
              <input
                type="checkbox"
                id="oSound"
                checked={settings.sound}
                onChange={(e) => updateSetting('sound', e.target.checked)}
              />
              <i />
            </label>
            <label className="row">
              <span>
                Vibration<small>Phones that support it</small>
              </span>
              <input
                type="checkbox"
                id="oVib"
                checked={settings.vib}
                onChange={(e) => updateSetting('vib', e.target.checked)}
              />
              <i />
            </label>
            <label className="row">
              <span>Screen shake</span>
              <input
                type="checkbox"
                id="oShake"
                checked={settings.shake}
                onChange={(e) => updateSetting('shake', e.target.checked)}
              />
              <i />
            </label>
            <label className="row">
              <span>
                Battery saver<small>Fewer particles, smoother on old phones</small>
              </span>
              <input
                type="checkbox"
                id="oLow"
                checked={settings.lowfx}
                onChange={(e) => updateSetting('lowfx', e.target.checked)}
              />
              <i />
            </label>
            <button type="button" className="btn block" onClick={() => act('back')}>
              DONE
            </button>
          </div>
        </section>

        {/* PAUSE SCREEN */}
        <section className={`screen ${screen === 'pause' ? 'on' : ''}`} id="sPause">
          <div className="card">
            <h2>PAUSED</h2>
            <button type="button" className="btn block" onClick={() => act('resume')}>
              RESUME
            </button>
            <div className="row2" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn ghost sm" onClick={() => act('restart')}>
                Restart
              </button>
              <button type="button" className="btn ghost sm" onClick={() => act('settings')}>
                Settings
              </button>
              <button type="button" className="btn ghost sm" onClick={() => act('menu')}>
                Menu
              </button>
            </div>
          </div>
        </section>

        {/* GAME OVER SCREEN */}
        <section className={`screen ${screen === 'over' ? 'on' : ''}`} id="sOver">
          <div className="card">
            <h2>GAME OVER</h2>
            <div className="bigscore" id="oScore">
              {gameOverScore.toLocaleString()}
            </div>
            <div className="badge" id="oBadge" hidden={!isNewBest}>
              NEW BEST!
            </div>
            <div className="stat">
              <div>
                BEST<b id="oBest">{gameOverBest.toLocaleString()}</b>
              </div>
              <div>
                LEVEL<b id="oLevel">{gameOverLevel}</b>
              </div>
            </div>
            <button type="button" className="btn block" onClick={() => act('play')}>
              PLAY AGAIN
            </button>
            <button type="button" className="btn ghost sm block" onClick={() => act('menu')}>
              Main menu
            </button>
          </div>
        </section>
      </div>

      {/* RIGHT VERTICAL AD (PC fullscreen only) */}
      {showPcVerticalAds && (
        <aside className="bs-pc-gutter bs-pc-gutter-right" aria-label="Advertisement">
          <AdSenseUnit
            key="pc-side-ad-right"
            slot="6114829581"
            format="auto"
            responsive={true}
            className="bs-vertical-ad"
            label="Advertisement"
          />
        </aside>
      )}
    </div>
  </div>
);
}

export { BallSmash as BallSmashGame };
export default BallSmash;
