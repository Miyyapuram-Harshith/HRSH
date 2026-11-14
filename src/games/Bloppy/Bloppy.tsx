/**
 * BLOPPY – Block Pop!  (a kids' block-puzzle game)
 * ---------------------------------------------------------------
 * Single-file React + TypeScript component. No images, no audio files,
 * no CSS framework: every sprite is CSS/SVG and every sound is synthesised.
 *
 * Fully integrated with HRSH Game Engine:
 * - GameComponentProps lifecycle (onGameStart, onGameEnd, onScoreUpdate)
 * - Safe Google AdSense monetization (mobile in-game banner + PC fullscreen gutters + modal ads)
 * - Responsive mobile-first layout with safe-area insets
 */
import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { GameComponentProps } from "../../types/game";

/* ================================================================== */
/*  Types                                                             */
/* ================================================================== */
type Cell = number; // 0 = empty, 1..8 = colour index
type Mood = "happy" | "cheer" | "wow" | "sad" | "sleepy";
type Mode = "classic" | "daily";
type ModalKind =
  | null
  | "reward"
  | "quests"
  | "shop"
  | "stickers"
  | "settings"
  | "help"
  | "pause"
  | "over"
  | "win";

interface Shape {
  cells: [number, number][];
  w: number;
  h: number;
  weight: number;
}
interface Piece {
  sid: number;
  color: number;
}
type Hand = (Piece | null)[];

interface Run {
  mode: Mode;
  grid: Cell[];
  hand: Hand;
  score: number;
  combo: number;
  maxCombo: number;
  lines: number;
  moves: number;
  hands: number;
  coins: number;
  revived: boolean;
  over: boolean;
  goal: number;
  goalDone: boolean;
  seed: number;
}

interface Quest {
  id: string;
  n: number;
  p: number;
  claimed: boolean;
}
interface Save {
  v: 1;
  best: number;
  coins: number;
  xp: number;
  level: number;
  inv: { shuffle: number; bomb: number; undo: number };
  theme: string;
  themes: string[];
  streak: number;
  lastClaim: string;
  stickers: string[];
  stats: {
    games: number;
    lines: number;
    blocks: number;
    bestCombo: number;
    daily: number;
    power: number;
  };
  quests: { date: string; list: Quest[] };
  daily: { date: string; done: boolean; best: number };
  opts: { sound: boolean; haptic: boolean; fx: boolean };
  run: Run | null;
  seenHelp: boolean;
}

interface FxBatch {
  id: number;
  cells: { i: number; color: number; d: number }[];
}
interface Toast {
  id: number;
  emoji: string;
  title: string;
  sub: string;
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
  rot: number;
  vr: number;
  kind: 0 | 1 | 2;
}

/* ================================================================== */
/*  Pieces                                                            */
/* ================================================================== */
const N = 8;

const BASE: { p: string[]; w: number }[] = [
  { p: ["#"], w: 3 },
  { p: ["##"], w: 5 },
  { p: ["###"], w: 5 },
  { p: ["####"], w: 3 },
  { p: ["#####"], w: 1.5 },
  { p: ["##", "##"], w: 5 },
  { p: ["###", "###", "###"], w: 1.5 },
  { p: ["###", "###"], w: 2.5 },
  { p: ["#.", "##"], w: 4 },
  { p: ["#..", "#..", "###"], w: 1.5 },
  { p: ["#.", "#.", "##"], w: 3 },
  { p: [".#", ".#", "##"], w: 3 },
  { p: [".#.", "###"], w: 3 },
  { p: [".##", "##."], w: 2.5 },
  { p: ["##", ".##"], w: 2.5 },
  { p: [".#.", "###", ".#."], w: 1 },
];

function normCells(cells: [number, number][]): [number, number][] {
  const mr = Math.min(...cells.map((c) => c[0]));
  const mc = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([r, c]) => [r - mr, c - mc] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

const SHAPES: Shape[] = (() => {
  const out: Shape[] = [];
  const seen = new Set<string>();
  for (const b of BASE) {
    let cells: [number, number][] = [];
    b.p.forEach((row, r) =>
      row.split("").forEach((ch, c) => {
        if (ch === "#") cells.push([r, c]);
      })
    );
    for (let k = 0; k < 4; k++) {
      cells = normCells(cells);
      const key = cells.join(";");
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          cells,
          w: Math.max(...cells.map((c) => c[1])) + 1,
          h: Math.max(...cells.map((c) => c[0])) + 1,
          weight: b.w,
        });
      }
      cells = cells.map(([r, c]) => [c, -r] as [number, number]);
    }
  }
  return out;
})();

/* ================================================================== */
/*  Small helpers                                                     */
/* ================================================================== */
function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const pad2 = (n: number) => String(n).padStart(2, "0");
const dateStr = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayStr = () => dateStr(new Date());
const yesterdayStr = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dateStr(d);
};
const needXp = (level: number) => 80 + level * 40;
const fmt = (n: number) => n.toLocaleString("en-US");

function checkIsMobile(): boolean {
  if (typeof window === "undefined") return false;
  const isNarrow = window.innerWidth <= 768;
  const hasCoarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const isTouch = hasCoarse || ("ontouchstart" in window) || (navigator.maxTouchPoints > 0);
  return isNarrow || (isTouch && window.innerWidth < 1024 && window.innerHeight >= window.innerWidth);
}

const fits = (g: Cell[], s: Shape, r: number, c: number) => {
  if (r < 0 || c < 0 || r + s.h > N || c + s.w > N) return false;
  for (const [a, b] of s.cells) if (g[(r + a) * N + c + b]) return false;
  return true;
};
const canPlace = (g: Cell[], s: Shape) => {
  for (let r = 0; r <= N - s.h; r++) for (let c = 0; c <= N - s.w; c++) if (fits(g, s, r, c)) return true;
  return false;
};
function findLines(g: Cell[]) {
  const rows: number[] = [];
  const cols: number[] = [];
  for (let i = 0; i < N; i++) {
    let rf = true;
    let cf = true;
    for (let j = 0; j < N; j++) {
      if (!g[i * N + j]) rf = false;
      if (!g[j * N + i]) cf = false;
    }
    if (rf) rows.push(i);
    if (cf) cols.push(i);
  }
  return { rows, cols };
}
function pickShape(rnd: () => number, crowded: number) {
  let tot = 0;
  const w = SHAPES.map((s) => {
    const k = s.cells.length;
    const ww = s.weight * (crowded > 0.5 ? (k <= 3 ? 2.2 : k >= 5 ? 0.35 : 1) : 1);
    tot += ww;
    return ww;
  });
  let x = rnd() * tot;
  for (let i = 0; i < w.length; i++) {
    x -= w[i];
    if (x <= 0) return i;
  }
  return 0;
}
function makeHand(grid: Cell[], rnd: () => number): Hand {
  const filled = grid.filter(Boolean).length / (N * N);
  for (let t = 0; t < 60; t++) {
    const hand: Piece[] = [0, 1, 2].map(() => ({
      sid: pickShape(rnd, filled),
      color: 1 + Math.floor(rnd() * 8),
    }));
    if (hand.some((p) => canPlace(grid, SHAPES[p.sid]))) return hand;
  }
  return [
    { sid: 0, color: 1 },
    { sid: 0, color: 4 },
    { sid: 0, color: 6 },
  ];
}
function snapTarget(grid: Cell[], s: Shape, fr: number, fc: number) {
  let best: { r: number; c: number } | null = null;
  let bd = 1.25;
  const r0 = Math.round(fr);
  const c0 = Math.round(fc);
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (!fits(grid, s, r, c)) continue;
      const d = Math.hypot(r - fr, c - fc) + (dr || dc ? 0.12 : 0);
      if (d < bd) {
        bd = d;
        best = { r, c };
      }
    }
  return best;
}
function findHint(grid: Cell[], hand: Hand) {
  let best = null as { idx: number; r: number; c: number; score: number } | null;
  hand.forEach((p, idx) => {
    if (!p) return;
    const s = SHAPES[p.sid];
    for (let r = 0; r <= N - s.h; r++)
      for (let c = 0; c <= N - s.w; c++) {
        if (!fits(grid, s, r, c)) continue;
        const g = grid.slice();
        s.cells.forEach(([a, b]) => (g[(r + a) * N + c + b] = 1));
        const l = findLines(g);
        const score = (l.rows.length + l.cols.length) * 10 + s.cells.length;
        if (!best || score > best.score) best = { idx, r, c, score };
      }
  });
  return best;
}

/* ================================================================== */
/*  AdSense Unit Component                                            */
/* ================================================================== */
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
  client = "ca-pub-1901141379807985",
  format = "auto",
  responsive = true,
  className = "",
  style,
  label = "Advertisement",
}: AdSenseUnitProps) {
  const adRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (typeof document !== "undefined" && !document.querySelector('script[src*="pagead2.googlesyndication.com"]')) {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
      script.crossOrigin = "anonymous";
      document.head.appendChild(script);
    }

    const timer = setTimeout(() => {
      if (pushedRef.current) return;
      const el = adRef.current;
      if (!el) return;
      if (el.getAttribute("data-adsbygoogle-status")) return;

      try {
        const win = window as unknown as { adsbygoogle?: unknown[] };
        win.adsbygoogle = win.adsbygoogle || [];
        win.adsbygoogle.push({});
        pushedRef.current = true;
      } catch (err) {
        console.warn("AdSense notice:", err);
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
        style={{ display: "block" }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format={format}
        data-full-width-responsive={responsive ? "true" : "false"}
      />
    </div>
  );
}

/* ================================================================== */
/*  Themes                                                            */
/* ================================================================== */
interface Theme {
  id: string;
  name: string;
  cost: number;
  bg: [string, string, string];
  ink: string;
  frame: string;
  slot: string;
  card: string;
  pal: string[];
}
const THEMES: Theme[] = [
  {
    id: "sky",
    name: "Sunny Sky",
    cost: 0,
    bg: ["#8fe3ff", "#c4aaff", "#ffbfe3"],
    ink: "#352a78",
    frame: "rgba(255,255,255,.55)",
    slot: "rgba(90,70,190,.16)",
    card: "rgba(255,255,255,.82)",
    pal: ["#ff5c8a", "#ff9a3c", "#ffd23f", "#3ddc84", "#2ec5f0", "#5b7cfa", "#a566ff", "#ff6b6b"],
  },
  {
    id: "candy",
    name: "Candy Shop",
    cost: 120,
    bg: ["#ffd9ea", "#ffb8d6", "#ffe9a6"],
    ink: "#7a1d54",
    frame: "rgba(255,255,255,.6)",
    slot: "rgba(190,60,120,.16)",
    card: "rgba(255,255,255,.85)",
    pal: ["#ff4d8d", "#ff8a5c", "#ffc93c", "#7ee081", "#4fd1c5", "#7aa2ff", "#c084fc", "#ff6f91"],
  },
  {
    id: "galaxy",
    name: "Galaxy Zoo",
    cost: 200,
    bg: ["#1a1060", "#3b1d9a", "#8a35e8"],
    ink: "#ffffff",
    frame: "rgba(255,255,255,.14)",
    slot: "rgba(255,255,255,.10)",
    card: "rgba(255,255,255,.16)",
    pal: ["#ff4fd8", "#ff9e2c", "#ffe44d", "#38f58f", "#2fd7ff", "#5d7dff", "#b36bff", "#ff5d73"],
  },
  {
    id: "meadow",
    name: "Happy Meadow",
    cost: 300,
    bg: ["#d3f8a8", "#8fe8b4", "#6fd3ff"],
    ink: "#145a42",
    frame: "rgba(255,255,255,.55)",
    slot: "rgba(20,110,80,.15)",
    card: "rgba(255,255,255,.82)",
    pal: ["#ff7a8a", "#ffa447", "#ffd84a", "#52c76a", "#2bb8d6", "#5b8def", "#9a74e6", "#f0657f"],
  },
];
const hex3 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixc = (h: string, t: string, a: number) => {
  const x = hex3(h);
  const y = hex3(t);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * a)).join(",")})`;
};
function themeVars(t: Theme): React.CSSProperties {
  const v: Record<string, string> = {
    "--bg1": t.bg[0],
    "--bg2": t.bg[1],
    "--bg3": t.bg[2],
    "--ink": t.ink,
    "--frame": t.frame,
    "--slot": t.slot,
    "--card": t.card,
  };
  t.pal.forEach((c, i) => {
    v[`--c${i + 1}`] = c;
    v[`--c${i + 1}l`] = mixc(c, "#ffffff", 0.5);
    v[`--c${i + 1}d`] = mixc(c, "#000000", 0.3);
  });
  return v as React.CSSProperties;
}

/* ================================================================== */
/*  Rewards / quests / stickers                                       */
/* ================================================================== */
interface Reward {
  coins: number;
  shuffle: number;
  bomb: number;
  undo: number;
  emoji: string;
  label: string;
}
const REWARDS: Reward[] = [
  { coins: 25, shuffle: 0, bomb: 0, undo: 0, emoji: "🪙", label: "25 coins" },
  { coins: 10, shuffle: 1, bomb: 0, undo: 0, emoji: "🔀", label: "Shuffle + 10" },
  { coins: 40, shuffle: 0, bomb: 0, undo: 0, emoji: "💰", label: "40 coins" },
  { coins: 15, shuffle: 0, bomb: 1, undo: 0, emoji: "💣", label: "Bomb + 15" },
  { coins: 60, shuffle: 0, bomb: 0, undo: 0, emoji: "👑", label: "60 coins" },
  { coins: 20, shuffle: 0, bomb: 0, undo: 1, emoji: "↩️", label: "Undo + 20" },
  { coins: 120, shuffle: 1, bomb: 1, undo: 1, emoji: "🎁", label: "MEGA box!" },
];

interface QuestDef {
  id: string;
  text: (n: number) => string;
  lo: number;
  hi: number;
  step: number;
  reward: number;
  emoji: string;
}
const QUEST_DEFS: QuestDef[] = [
  { id: "lines", text: (n) => `Pop ${n} lines`, lo: 10, hi: 24, step: 2, reward: 30, emoji: "💥" },
  { id: "score", text: (n) => `Score ${fmt(n)} in one game`, lo: 1000, hi: 3000, step: 500, reward: 40, emoji: "⭐" },
  { id: "combo", text: (n) => `Make a x${n} combo`, lo: 3, hi: 5, step: 1, reward: 35, emoji: "🔥" },
  { id: "games", text: (n) => `Play ${n} games`, lo: 2, hi: 4, step: 1, reward: 20, emoji: "🎮" },
  { id: "blocks", text: (n) => `Place ${n} blocks`, lo: 30, hi: 60, step: 10, reward: 20, emoji: "🧱" },
  { id: "power", text: (n) => `Use ${n} power-up`, lo: 1, hi: 2, step: 1, reward: 25, emoji: "⚡" },
];
function makeQuests(date: string): Quest[] {
  const rnd = mulberry(hashStr("q" + date));
  const pool = QUEST_DEFS.slice();
  const out: Quest[] = [];
  for (let k = 0; k < 3; k++) {
    const d = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    const steps = Math.floor((d.hi - d.lo) / d.step) + 1;
    out.push({ id: d.id, n: d.lo + Math.floor(rnd() * steps) * d.step, p: 0, claimed: false });
  }
  return out;
}

interface Sticker {
  id: string;
  emoji: string;
  name: string;
  how: string;
  test: (s: Save) => boolean;
}
const STICKERS: Sticker[] = [
  { id: "chick", emoji: "🐣", name: "First Pop", how: "Pop your first line", test: (s) => s.stats.lines >= 1 },
  { id: "panda", emoji: "🐼", name: "Line Lover", how: "Pop 25 lines", test: (s) => s.stats.lines >= 25 },
  { id: "fox", emoji: "🦊", name: "Row Ranger", how: "Pop 100 lines", test: (s) => s.stats.lines >= 100 },
  { id: "frog", emoji: "🐸", name: "Combo Cub", how: "Make a x3 combo", test: (s) => s.stats.bestCombo >= 3 },
  { id: "unicorn", emoji: "🦄", name: "Combo Queen", how: "Make a x6 combo", test: (s) => s.stats.bestCombo >= 6 },
  { id: "octo", emoji: "🐙", name: "Score Star", how: "Score 1,000", test: (s) => s.best >= 1000 },
  { id: "lion", emoji: "🦁", name: "Big Roar", how: "Score 5,000", test: (s) => s.best >= 5000 },
  { id: "tiger", emoji: "🐯", name: "Tiger Titan", how: "Score 15,000", test: (s) => s.best >= 15000 },
  { id: "penguin", emoji: "🐧", name: "Daily Hero", how: "Finish a Daily Challenge", test: (s) => s.stats.daily >= 1 },
  { id: "butterfly", emoji: "🦋", name: "Streak Starter", how: "3-day reward streak", test: (s) => s.streak >= 3 },
  { id: "koala", emoji: "🐨", name: "Week Wonder", how: "7-day reward streak", test: (s) => s.streak >= 7 },
  { id: "monkey", emoji: "🐵", name: "Level 5 Pal", how: "Reach level 5", test: (s) => s.level >= 5 },
];

/* ================================================================== */
/*  Save                                                              */
/* ================================================================== */
const SAVE_KEY = "bloppy.save.v1";
function defaultSave(): Save {
  const d = todayStr();
  return {
    v: 1,
    best: 0,
    coins: 40,
    xp: 0,
    level: 1,
    inv: { shuffle: 2, bomb: 1, undo: 2 },
    theme: "sky",
    themes: ["sky"],
    streak: 0,
    lastClaim: "",
    stickers: [],
    stats: { games: 0, lines: 0, blocks: 0, bestCombo: 0, daily: 0, power: 0 },
    quests: { date: d, list: makeQuests(d) },
    daily: { date: d, done: false, best: 0 },
    opts: { sound: true, haptic: true, fx: true },
    run: null,
    seenHelp: false,
  };
}
function ensureDay(s: Save): Save {
  const d = todayStr();
  let out = s;
  if (s.quests.date !== d) out = { ...out, quests: { date: d, list: makeQuests(d) } };
  if (s.daily.date !== d) out = { ...out, daily: { date: d, done: false, best: 0 } };
  return out;
}
function loadSave(): Save {
  const base = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const r = JSON.parse(raw) as Partial<Save>;
      const merged: Save = {
        ...base,
        ...r,
        inv: { ...base.inv, ...(r.inv || {}) },
        stats: { ...base.stats, ...(r.stats || {}) },
        opts: { ...base.opts, ...(r.opts || {}) },
        quests: r.quests && Array.isArray(r.quests.list) ? r.quests : base.quests,
        daily: r.daily || base.daily,
        themes: Array.isArray(r.themes) && r.themes.length ? r.themes : base.themes,
        stickers: Array.isArray(r.stickers) ? r.stickers : [],
        run: r.run && Array.isArray(r.run.grid) && r.run.grid.length === N * N ? r.run : null,
      };
      return ensureDay(merged);
    }
  } catch {
    /* ignore */
  }
  return base;
}
const validStreak = (s: Save) => (s.lastClaim === todayStr() || s.lastClaim === yesterdayStr() ? s.streak : 0);

function addXp(s: Save, xp: number): Save {
  let { level, xp: x, coins } = s;
  x += xp;
  while (x >= needXp(level)) {
    x -= needXp(level);
    level++;
    coins += 25;
  }
  return { ...s, xp: x, level, coins };
}
interface Ev {
  lines?: number;
  blocks?: number;
  combo?: number;
  score?: number;
  games?: number;
  power?: number;
}
function recordEv(s: Save, e: Ev): Save {
  const st = { ...s.stats };
  st.lines += e.lines || 0;
  st.blocks += e.blocks || 0;
  st.games += e.games || 0;
  st.power += e.power || 0;
  st.bestCombo = Math.max(st.bestCombo, e.combo || 0);
  const list = s.quests.list.map((q) => {
    if (q.claimed) return q;
    let p = q.p;
    if (q.id === "lines") p += e.lines || 0;
    if (q.id === "blocks") p += e.blocks || 0;
    if (q.id === "games") p += e.games || 0;
    if (q.id === "power") p += e.power || 0;
    if (q.id === "combo") p = Math.max(p, e.combo || 0);
    if (q.id === "score") p = Math.max(p, e.score || 0);
    return { ...q, p: Math.min(p, q.n) };
  });
  return { ...s, stats: st, quests: { ...s.quests, list } };
}

/* ================================================================== */
/*  Sound + haptics                                                   */
/* ================================================================== */
type AnyWin = Window & { webkitAudioContext?: typeof AudioContext };
let AC: AudioContext | null = null;
const OPTS = { sound: true, haptic: true, fx: true };
function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!AC) {
    try {
      const C = window.AudioContext || (window as AnyWin).webkitAudioContext;
      if (!C) return null;
      AC = new C();
    } catch {
      return null;
    }
  }
  if (AC.state === "suspended") AC.resume().catch(() => undefined);
  return AC;
}
function tone(f: number, d: number, type: OscillatorType = "sine", vol = 0.07, delay = 0, slide = 0) {
  if (!OPTS.sound) return;
  const c = ac();
  if (!c) return;
  try {
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + d + 0.05);
  } catch {
    /* ignore */
  }
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
const sfx = {
  pick: () => tone(660, 0.07, "sine", 0.05, 0, 200),
  place: () => {
    tone(260, 0.1, "triangle", 0.1, 0, -120);
    tone(520, 0.05, "sine", 0.04);
  },
  bad: () => tone(170, 0.18, "sawtooth", 0.05, 0, -60),
  clear: (lines: number, combo: number) => {
    const base = Math.min(combo, 4);
    for (let i = 0; i < lines + 2; i++) tone(SCALE[Math.min(base + i, 8)], 0.18, "triangle", 0.08, i * 0.07);
  },
  coin: () => {
    tone(988, 0.08, "square", 0.04);
    tone(1319, 0.16, "square", 0.04, 0.07);
  },
  power: () => {
    tone(400, 0.25, "sawtooth", 0.05, 0, 700);
    tone(1200, 0.12, "triangle", 0.06, 0.2);
  },
  boom: () => {
    tone(150, 0.4, "sawtooth", 0.1, 0, -100);
    tone(90, 0.4, "square", 0.08, 0, -40);
  },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, "triangle", 0.08, i * 0.1)),
  over: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.3, "triangle", 0.07, i * 0.17)),
  tap: () => tone(700, 0.05, "sine", 0.04),
};
function vib(p: number | number[]) {
  if (!OPTS.haptic || typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(p);
  } catch {
    /* ignore */
  }
}

/* ================================================================== */
/*  Faces (data-URI SVG backgrounds for the blocks)                   */
/* ================================================================== */
const face = (inner: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 30'>${inner}</svg>`
  )}")`;
const INK = "#2a1f5e";
const CHEEK = "<circle cx='5.5' cy='19' r='3' fill='#ff6fa5' opacity='.55'/><circle cx='34.5' cy='19' r='3' fill='#ff6fa5' opacity='.55'/>";
const FACE_SMILE = face(
  `${CHEEK}<circle cx='12' cy='10' r='4.2' fill='${INK}'/><circle cx='28' cy='10' r='4.2' fill='${INK}'/><circle cx='13.4' cy='8.6' r='1.5' fill='#fff'/><circle cx='29.4' cy='8.6' r='1.5' fill='#fff'/><path d='M15 19 Q20 25 25 19' stroke='${INK}' stroke-width='2.4' fill='none' stroke-linecap='round'/>`
);
const FACE_WOW = face(
  `${CHEEK}<circle cx='12' cy='10' r='5' fill='#fff' stroke='${INK}' stroke-width='1.6'/><circle cx='28' cy='10' r='5' fill='#fff' stroke='${INK}' stroke-width='1.6'/><circle cx='12' cy='10.5' r='2.4' fill='${INK}'/><circle cx='28' cy='10.5' r='2.4' fill='${INK}'/><ellipse cx='20' cy='22' rx='3.2' ry='4' fill='${INK}'/>`
);
const FACE_JOY = face(
  `${CHEEK}<path d='M7 12 Q12 5 17 12' stroke='${INK}' stroke-width='2.6' fill='none' stroke-linecap='round'/><path d='M23 12 Q28 5 33 12' stroke='${INK}' stroke-width='2.6' fill='none' stroke-linecap='round'/><path d='M13 18 Q20 29 27 18 Z' fill='${INK}'/><path d='M16 22.5 Q20 26 24 22.5 Q20 21 16 22.5Z' fill='#ff7aa8'/>`
);

/* ================================================================== */
/*  CSS                                                               */
/* ================================================================== */
const CSS = `
.bp,.bp *{box-sizing:border-box}
.bp{position:relative;width:100%;height:100%;min-height:560px;overflow:hidden;color:var(--ink);
 font-family:"Fredoka","Baloo 2","Nunito",ui-rounded,"SF Pro Rounded",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-weight:600;
 background:linear-gradient(165deg,var(--bg1),var(--bg2) 55%,var(--bg3));
 touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;overscroll-behavior:none;
 border-radius:1rem}
:where(.bp) :is(h1,h2,h3,p,ul){margin:0;padding:0}
:where(.bp) button{font:inherit;font-weight:inherit;color:inherit;border:0;background:none;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent}
.big,.dcard,.stack>*,.home .in>*{flex:none}
.bp button:focus-visible{outline:3px solid #fff;outline-offset:2px;border-radius:14px}
.bp canvas.pf{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:70}

.bp:fullscreen,
.bp:-webkit-full-screen {
  width: 100vw !important;
  height: 100vh !important;
  min-height: 100vh !important;
  border-radius: 0 !important;
}

.bp-stage {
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

.bp-pc-gutter {
  flex: 1 1 0;
  height: 100%;
  max-width: 280px;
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

.bp-pc-gutter .bs-ad-container {
  width: 100%;
  max-width: 240px;
  height: min(600px, 85vh);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.bs-ad-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.bp-mobile-ad-bar {
  width: 100%;
  max-width: 440px;
  min-height: 50px;
  max-height: 85px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 0 auto 4px auto;
  flex-shrink: 0;
  z-index: 10;
  padding: 0 4px;
  box-sizing: border-box;
}

.bp-mobile-ad-bar .bs-ad-container {
  width: 100%;
  height: 100%;
  max-height: 80px;
}

.bp-mobile-ad-bar ins.adsbygoogle {
  width: 100%;
  min-height: 50px;
  max-height: 75px;
}

.bs-ad-label {
  display: block;
  font-size: 8px;
  color: rgba(255, 255, 255, 0.45);
  text-transform: uppercase;
  letter-spacing: 1.5px;
  margin-bottom: 2px;
  text-align: center;
  font-weight: 700;
  pointer-events: none;
}

/* background bubbles */
.bgfx{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.bgfx i{position:absolute;bottom:-14vmin;left:var(--x);width:var(--s);height:var(--s);border-radius:50%;background:rgba(255,255,255,.32);animation:rise var(--t) linear var(--d) infinite}
.bgfx i:nth-child(3n){border-radius:32%;background:rgba(255,255,255,.2)}
.bgfx i:nth-child(4n){background:rgba(255,255,255,.14)}
.nofx .bgfx i,.nofx .mas,.nofx .pc,.nofx .lg span{animation:none!important}
@keyframes rise{to{transform:translateY(-125dvh) rotate(300deg)}}

/* chips / buttons */
.chip{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 13px;border-radius:99px;background:var(--card);box-shadow:0 4px 0 rgba(0,0,0,.12);font-weight:700;font-size:clamp(15px,4.2vw,19px);color:var(--ink);white-space:nowrap}
.chip.bump{animation:chipbump .45s}
.ibtn{position:relative;width:42px;height:42px;border-radius:14px;background:var(--card);box-shadow:0 4px 0 rgba(0,0,0,.14);display:grid;place-items:center;font-size:21px;color:var(--ink);transition:transform .1s,box-shadow .1s}
.ibtn:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(0,0,0,.14)}
.big{--sh:#c92a73;--glow:rgba(255,79,154,.4);position:relative;display:block;width:100%;padding:13px 18px;border-radius:22px;font-weight:700;font-size:clamp(21px,6.2vw,28px);color:#fff;letter-spacing:.5px;text-shadow:0 2px 0 rgba(0,0,0,.2);
 background:linear-gradient(180deg,#ff8ac0,#ff4f9a);box-shadow:0 6px 0 var(--sh),0 12px 22px var(--glow);transition:transform .1s,box-shadow .1s}
.big:active{transform:translateY(5px);box-shadow:0 1px 0 var(--sh)}
.big.green{--sh:#1b8f4a;--glow:rgba(47,196,106,.4);background:linear-gradient(180deg,#7bea9c,#2fc46a)}
.big.blue{--sh:#1c6fb3;--glow:rgba(46,140,240,.4);background:linear-gradient(180deg,#7cc8ff,#2e8cf0)}
.big.gold{--sh:#c47a06;--glow:rgba(255,170,30,.45);background:linear-gradient(180deg,#ffe27a,#ffb020)}
.big.gray{--sh:#8b86a8;--glow:rgba(0,0,0,.12);background:linear-gradient(180deg,#d7d3ea,#b4afd0)}
.big.sm{font-size:clamp(16px,4.6vw,19px);padding:10px 14px;border-radius:16px}
.big.pulse{animation:pulse 1.3s ease-in-out infinite}
.dot{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 4px;border-radius:99px;background:#ff3b6b;color:#fff;font-size:11px;line-height:18px;text-align:center;border:2px solid #fff;animation:pulse 1s infinite}

/* ---------- HOME ---------- */
.home{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;overflow-y:auto;touch-action:pan-y;
 padding:calc(env(safe-area-inset-top) + 10px) 16px calc(env(safe-area-inset-bottom) + 18px)}
.home>.in{width:min(100%,420px);margin:auto;display:flex;flex-direction:column;align-items:center;gap:clamp(8px,1.8dvh,16px)}
.hrow{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px}
.lg{display:flex;gap:2px;font-size:clamp(54px,18vw,86px);line-height:1;font-weight:700;margin-top:4px}
.lg span{display:inline-block;color:var(--lc);-webkit-text-stroke:3px rgba(255,255,255,.95);paint-order:stroke fill;text-shadow:0 6px 0 rgba(0,0,0,.16);animation:hop 1.6s ease-in-out infinite;animation-delay:calc(var(--i)*.12s)}
.tag{font-size:clamp(14px,4vw,18px);letter-spacing:4px;font-weight:700;opacity:.8;margin-top:-6px}
.xpbar{width:100%;height:20px;border-radius:99px;background:var(--card);box-shadow:inset 0 2px 4px rgba(0,0,0,.12);overflow:hidden;position:relative}
.xpbar b{position:absolute;inset:0 auto 0 0;border-radius:99px;background:linear-gradient(90deg,#3ddc84,#2ec5f0,#a566ff);transition:width .6s}
.xpbar span{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;font-weight:700;color:var(--ink)}
.icons{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;width:100%}
.icons button{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 4px 8px;border-radius:18px;background:var(--card);box-shadow:0 5px 0 rgba(0,0,0,.12);font-size:12px;font-weight:700;color:var(--ink);transition:transform .1s}
.icons button:active{transform:translateY(4px)}
.icons button i{font-style:normal;font-size:28px;line-height:1.1}
.dcard{width:100%;display:flex;align-items:center;gap:12px;text-align:left;padding:12px 14px;border-radius:22px;color:#fff;background:linear-gradient(135deg,#ff9a3c,#ff4f9a 60%,#a566ff);box-shadow:0 6px 0 #a02c80,0 14px 24px rgba(160,44,128,.35);transition:transform .1s}
.dcard:active{transform:translateY(5px);box-shadow:0 1px 0 #a02c80}
.dcard i{font-style:normal;font-size:34px}
.dcard b{display:block;font-size:clamp(17px,5vw,21px);text-shadow:0 2px 0 rgba(0,0,0,.18)}
.dcard small{display:block;font-size:13px;opacity:.95}
.dcard.done{background:linear-gradient(135deg,#7bea9c,#2fc46a);box-shadow:0 6px 0 #1b8f4a}

/* ---------- GAME ---------- */
.game{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,1.3dvh,12px);
 padding:calc(env(safe-area-inset-top) + 8px) 12px calc(env(safe-area-inset-bottom) + 10px);
 --bs:min(94vw,calc((100dvh - 240px)/1.36),560px);--cs:calc(var(--bs)*.11875)}
.hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;width:min(100%,var(--bs));flex:none}
.hdr .grp{display:flex;gap:8px;align-items:center}
.srow{display:flex;align-items:center;justify-content:center;gap:10px;width:min(100%,var(--bs));flex:none;min-height:60px;position:relative}
.sbox{display:flex;flex-direction:column;align-items:center;min-width:0}
.score{font-size:clamp(34px,11vw,60px);font-weight:700;line-height:1;font-variant-numeric:tabular-nums;background:linear-gradient(90deg,#ff5c8a,#ffb02e,#3ddc84,#2ec5f0,#a566ff,#ff5c8a);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:flow 6s linear infinite;filter:drop-shadow(0 3px 0 rgba(255,255,255,.75))}
.score.bump{animation:flow 6s linear infinite,sbump .3s}
.combo{font-size:clamp(14px,4vw,18px);font-weight:700;color:#fff;padding:2px 12px;border-radius:99px;background:linear-gradient(90deg,#ff9a3c,#ff4f6a);box-shadow:0 3px 0 rgba(0,0,0,.15);animation:pulse .6s ease-in-out infinite;margin-top:2px}
.goal{width:clamp(120px,40vw,190px);height:20px;border-radius:99px;background:var(--card);overflow:hidden;position:relative;margin-top:3px;box-shadow:inset 0 2px 3px rgba(0,0,0,.12)}
.goal b{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#ffb020,#ff4f9a);border-radius:99px;transition:width .5s}
.goal span{position:absolute;inset:0;display:grid;place-items:center;font-size:12px;font-weight:700;color:var(--ink)}
.say{margin-top:3px;max-width:min(62vw,260px);padding:3px 12px;border-radius:99px;background:#fff;color:#3b2a7a;font-size:clamp(12px,3.6vw,15px);box-shadow:0 3px 0 rgba(0,0,0,.12);animation:pop .3s cubic-bezier(.2,1.5,.4,1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bubble{position:absolute;left:0;top:-4px;max-width:46%;padding:6px 10px;border-radius:14px 14px 14px 4px;background:#fff;color:#3b2a7a;font-size:13px;line-height:1.15;box-shadow:0 4px 0 rgba(0,0,0,.1);animation:pop .3s cubic-bezier(.2,1.5,.4,1);z-index:6;transform-origin:bottom left;pointer-events:none}
.mas{display:block;animation:mbob 2.4s ease-in-out infinite;transform-origin:50% 90%;filter:drop-shadow(0 4px 0 rgba(0,0,0,.12))}
.mas.cheer{animation:mjump .45s ease-in-out 3}
.mas.wow{animation:mwow .5s ease-in-out 2}
.mas.sad{animation:none;transform:translateY(5px) scaleY(.94)}
.mas.sleepy{animation:mbob 4s ease-in-out infinite}
.mas .eye{transform-box:fill-box;transform-origin:center;animation:blink 4.2s infinite}

.board{position:relative;flex:none;width:var(--bs);height:var(--bs);padding:calc(var(--bs)*.025);border-radius:calc(var(--bs)*.06);background:var(--frame);box-shadow:0 8px 0 rgba(0,0,0,.1),0 18px 32px rgba(40,20,100,.22),inset 0 0 0 3px rgba(255,255,255,.55)}
.board.shk{animation:shake .45s}
.grid{position:relative;width:100%;height:100%;display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);touch-action:none}
.cell{position:relative;font-size:var(--cs)}
.cell::before{content:"";position:absolute;inset:6%;border-radius:26%;background:var(--slot)}
.cell.on::before{display:none}
.blk{position:absolute;inset:5%;border-radius:27%;
 background:radial-gradient(120% 95% at 30% 12%,var(--l),var(--b) 58%,var(--d));
 box-shadow:inset 0 -.13em 0 rgba(0,0,0,.17),inset 0 .09em .08em rgba(255,255,255,.6),0 .06em .14em rgba(0,0,0,.25)}
.blk::before{content:"";position:absolute;left:14%;right:14%;top:24%;bottom:12%;background:${FACE_SMILE} center/contain no-repeat}
.blk::after{content:"";position:absolute;left:14%;top:9%;width:34%;height:15%;border-radius:99px;background:rgba(255,255,255,.55);transform:rotate(-8deg)}
.blk.hot::before{background-image:${FACE_WOW}}
.blk.hot{animation:hot .5s ease-in-out infinite alternate}
.blk.joy::before{background-image:${FACE_JOY}}
.blk.pop{animation:bpop .38s cubic-bezier(.2,1.4,.4,1)}
.blk.ghost{opacity:.55}
.blk.hint{opacity:.55;animation:hint .9s ease-in-out infinite}
.k1{--b:var(--c1);--l:var(--c1l);--d:var(--c1d)}.k2{--b:var(--c2);--l:var(--c2l);--d:var(--c2d)}
.k3{--b:var(--c3);--l:var(--c3l);--d:var(--c3d)}.k4{--b:var(--c4);--l:var(--c4l);--d:var(--c4d)}
.k5{--b:var(--c5);--l:var(--c5l);--d:var(--c5d)}.k6{--b:var(--c6);--l:var(--c6l);--d:var(--c6d)}
.k7{--b:var(--c7);--l:var(--c7l);--d:var(--c7d)}.k8{--b:var(--c8);--l:var(--c8l);--d:var(--c8d)}
.cell.fx{position:absolute;width:12.5%;height:12.5%;pointer-events:none;z-index:3}
.cell.fx .blk{animation:bye .6s ease-in both;animation-delay:var(--d0)}
.cell.fx::before{display:none}
.cell.bomb::after{content:"";position:absolute;inset:3%;border-radius:24%;background:rgba(255,70,70,.35);border:2px dashed #ff3d3d;z-index:2}
.grid.aim{cursor:crosshair}
.praise{position:absolute;left:50%;top:40%;z-index:8;white-space:nowrap;font-size:clamp(34px,11.5vw,66px);font-weight:700;color:#fff;-webkit-text-stroke:6px var(--pc);paint-order:stroke fill;text-shadow:0 6px 0 var(--pc);pointer-events:none;animation:praise 1.15s cubic-bezier(.2,1.4,.4,1) forwards}
.aimtip{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);background:#ff3d3d;color:#fff;border-radius:99px;padding:3px 12px;font-size:14px;white-space:nowrap;box-shadow:0 3px 0 rgba(0,0,0,.2);animation:pulse .8s infinite}

.tray{display:flex;flex:none;width:var(--bs);height:calc(var(--bs)*.36)}
.slot{flex:1;display:grid;place-items:center;position:relative;touch-action:none;cursor:grab;min-width:0}
.pc{display:grid;grid-template-columns:repeat(var(--w),var(--ts));grid-template-rows:repeat(var(--h),var(--ts));filter:drop-shadow(0 6px 3px rgba(40,20,100,.25));animation:float 2.8s ease-in-out infinite;animation-delay:var(--fd)}
.tc{position:relative;font-size:var(--ts)}
.slot.drag .pc{opacity:.2;animation:none}
.slot.no .pc{animation:nope .4s}
.slot.dead .pc{filter:grayscale(.85) opacity(.6);animation:none}
.fl{position:fixed;left:0;top:0;z-index:60;pointer-events:none;will-change:transform}
.fl .pc{display:grid;animation:lift .15s ease-out both;filter:drop-shadow(0 12px 8px rgba(40,20,100,.35))}

.pw{display:flex;gap:10px;flex:none;width:var(--bs)}
.pwb{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;gap:0;padding:6px 2px 5px;border-radius:18px;background:var(--card);box-shadow:0 5px 0 rgba(0,0,0,.12);color:var(--ink);font-size:12px;font-weight:700;transition:transform .1s}
.pwb:active{transform:translateY(4px);box-shadow:0 1px 0 rgba(0,0,0,.12)}
.pwb i{font-style:normal;font-size:clamp(22px,7vw,30px);line-height:1.1}
.pwb.on{background:#ffe27a;animation:pulse .7s infinite}
.pwb .n{position:absolute;top:-6px;right:-3px;min-width:22px;height:22px;border-radius:99px;background:#ff4f9a;color:#fff;font-size:13px;line-height:22px;border:2px solid #fff}
.pwb .n.z{background:#ffb020}

/* landscape phones */
@media (orientation:landscape) and (max-height:620px){
 .game{display:grid;--bs:calc(100dvh - 74px);grid-template-columns:var(--bs) minmax(0,1fr);grid-template-rows:auto auto 1fr auto;grid-template-areas:"hdr hdr" "board score" "board tray" "board pw";column-gap:18px;row-gap:8px;justify-content:center;align-content:center}
 .hdr{grid-area:hdr;width:100%}
 .board{grid-area:board;align-self:center}
 .srow{grid-area:score;width:100%}
 .tray{grid-area:tray;width:100%;align-self:center;height:calc(var(--bs)*.36)}
 .pw{grid-area:pw;width:100%}
}

/* ---------- MODALS ---------- */
.ov{position:absolute;inset:0;z-index:40;display:grid;place-items:center;padding:14px;background:rgba(45,22,100,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:fade .2s;touch-action:pan-y;overflow-y:auto}
.mdl{--ink:#3b2a7a;position:relative;width:min(100%,420px);max-height:min(94dvh,760px);overflow-y:auto;border-radius:30px;padding:20px 16px 16px;background:linear-gradient(180deg,#fff,#fff4fd);color:var(--ink);text-align:center;box-shadow:0 10px 0 rgba(0,0,0,.14),0 30px 60px rgba(0,0,0,.35);animation:pop .4s cubic-bezier(.2,1.4,.4,1);touch-action:pan-y;margin:auto}
.mdl h2{font-size:clamp(26px,7.5vw,34px);font-weight:700;margin-bottom:8px;background:linear-gradient(90deg,#ff4f9a,#a566ff,#2e8cf0);-webkit-background-clip:text;background-clip:text;color:transparent}
.mdl p{font-size:15px;line-height:1.35;opacity:.85}
.mdl .x{position:absolute;top:10px;right:10px;width:36px;height:36px;border-radius:12px;background:#f0e9ff;font-size:18px;color:#6a4fd0;font-weight:700}
.stack{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.row2{display:flex;gap:10px}
.row2>*{flex:1}
.cal{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
.day{position:relative;padding:8px 2px;border-radius:16px;background:#f3ecff;font-size:12px;font-weight:700;display:flex;flex-direction:column;align-items:center;gap:2px}
.day i{font-style:normal;font-size:26px}
.day.past{background:#d9f8e5}
.day.past::after{content:"✔";position:absolute;top:2px;right:6px;color:#1b8f4a;font-size:13px}
.day.now{background:#ffe9a8;box-shadow:0 0 0 3px #ffb020;animation:pulse 1s infinite}
.day.d7{grid-column:span 2}
.q{display:flex;align-items:center;gap:10px;padding:10px;border-radius:18px;background:#f3ecff;text-align:left;margin-top:8px}
.q>i{font-style:normal;font-size:30px}
.q .t{flex:1;min-width:0;font-size:15px}
.q .bar{height:12px;border-radius:99px;background:#fff;margin-top:5px;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.15)}
.q .bar b{display:block;height:100%;background:linear-gradient(90deg,#3ddc84,#2ec5f0);border-radius:99px;transition:width .4s}
.q button{flex:none;padding:8px 12px;border-radius:14px;background:#ffb020;color:#fff;font-weight:700;box-shadow:0 3px 0 #c47a06}
.q button:disabled{background:#d7d3ea;box-shadow:0 3px 0 #b4afd0;cursor:default}
.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.stk{padding:10px 4px;border-radius:18px;background:#f3ecff;font-size:12px;line-height:1.15;display:flex;flex-direction:column;align-items:center;gap:2px}
.stk i{font-style:normal;font-size:38px;line-height:1.1}
.stk.lock{opacity:.55}.stk.lock i{filter:grayscale(1) brightness(.7)}
.stk small{opacity:.75;font-size:11px}
.shopr{display:flex;align-items:center;gap:10px;padding:10px;border-radius:18px;background:#f3ecff;text-align:left;margin-top:8px}
.shopr i{font-style:normal;font-size:30px}
.shopr .t{flex:1;font-size:15px}.shopr small{display:block;opacity:.7;font-size:12px}
.sw{width:46px;height:46px;border-radius:14px;flex:none;box-shadow:inset 0 0 0 3px rgba(255,255,255,.7),0 2px 0 rgba(0,0,0,.15)}
.mini{flex:none;padding:8px 12px;border-radius:14px;background:#2fc46a;color:#fff;font-weight:700;box-shadow:0 3px 0 #1b8f4a;font-size:14px}
.mini.gold{background:#ffb020;box-shadow:0 3px 0 #c47a06}
.mini.off{background:#d7d3ea;box-shadow:0 3px 0 #b4afd0}
.mini.eq{background:#a566ff;box-shadow:0 3px 0 #6c3fc6}
.tog{display:flex;align-items:center;justify-content:space-between;padding:12px 4px;border-bottom:2px dashed #eadfff;font-size:17px;text-align:left}
.tog button{width:58px;height:32px;border-radius:99px;background:#d7d3ea;position:relative;transition:background .2s}
.tog button::after{content:"";position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 2px 0 rgba(0,0,0,.2);transition:transform .2s cubic-bezier(.3,1.5,.5,1)}
.tog button.on{background:linear-gradient(90deg,#3ddc84,#2ec5f0)}
.tog button.on::after{transform:translateX(26px)}
.bigscore{font-size:clamp(46px,15vw,66px);font-weight:700;line-height:1.05;color:#ff8a00;text-shadow:0 4px 0 #ffe0a8}
.badge{display:inline-block;padding:4px 14px;border-radius:99px;background:linear-gradient(90deg,#ff9a3c,#ff4f9a);color:#fff;font-weight:700;font-size:15px;animation:pulse .8s infinite}
.stats{display:flex;justify-content:space-around;margin:10px 0 2px}
.stats div{font-size:12px;opacity:.8}.stats b{display:block;font-size:22px;opacity:1;color:var(--ink)}
.steps{list-style:none;text-align:left;display:flex;flex-direction:column;gap:8px;margin:8px 0}
.steps li{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:16px;background:#f3ecff;font-size:15px;line-height:1.25}
.steps li i{font-style:normal;font-size:28px}
.toasts{position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top) + 8px);z-index:80;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
.toast{display:flex;align-items:center;gap:10px;padding:8px 16px 8px 10px;border-radius:20px;background:#fff;color:#3b2a7a;box-shadow:0 6px 0 rgba(0,0,0,.12),0 12px 24px rgba(0,0,0,.2);animation:drop 3s ease forwards;max-width:92vw;text-align:left}
.toast i{font-style:normal;font-size:34px}.toast b{display:block;font-size:16px}.toast small{opacity:.75;font-size:13px}
.adbox{width:100%;margin-top:10px;min-height:50px;text-align:center;touch-action:pan-y}

/* ---------- keyframes ---------- */
@keyframes fade{from{opacity:0}}
@keyframes pop{from{opacity:0;transform:translateY(24px) scale(.88)}}
@keyframes flow{to{background-position:300% 0}}
@keyframes hop{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-.16em) rotate(-3deg)}}
@keyframes pulse{50%{transform:scale(1.06)}}
@keyframes chipbump{40%{transform:scale(1.25) rotate(-3deg)}}
@keyframes sbump{40%{transform:scale(1.14)}}
@keyframes bpop{0%{transform:scale(.3)}60%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes bye{0%{transform:scale(1);filter:brightness(1)}28%{transform:scale(1.3);filter:brightness(1.7)}100%{transform:scale(0) rotate(140deg);opacity:0}}
@keyframes hot{to{transform:scale(1.07);filter:brightness(1.22)}}
@keyframes hint{50%{opacity:.9;transform:scale(1.05)}}
@keyframes float{50%{transform:translateY(-5px)}}
@keyframes lift{from{transform:scale(.62)}}
@keyframes nope{20%{transform:translateX(-8px)}45%{transform:translateX(8px)}70%{transform:translateX(-5px)}}
@keyframes shake{15%{transform:translate(-6px,3px) rotate(-.6deg)}35%{transform:translate(6px,-3px) rotate(.6deg)}55%{transform:translate(-4px,2px)}75%{transform:translate(3px,-2px)}}
@keyframes praise{0%{opacity:0;transform:translate(-50%,-50%) scale(.2) rotate(-14deg)}22%{opacity:1;transform:translate(-50%,-50%) scale(1.25) rotate(5deg)}45%{transform:translate(-50%,-50%) scale(1) rotate(-2deg)}75%{opacity:1;transform:translate(-50%,-56%) scale(1)}100%{opacity:0;transform:translate(-50%,-110%) scale(1.05)}}
@keyframes mbob{50%{transform:translateY(-4px) scaleY(1.03)}}
@keyframes mjump{50%{transform:translateY(-14px) rotate(6deg)}}
@keyframes mwow{50%{transform:scale(1.15)}}
@keyframes blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
@keyframes drop{0%{opacity:0;transform:translateY(-30px) scale(.9)}10%,82%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-20px)}}
@media (prefers-reduced-motion:reduce){.bgfx i,.mas,.pc,.lg span,.combo,.dot,.big.pulse{animation:none!important}}
`;

/* ================================================================== */
/*  Small presentational components                                   */
/* ================================================================== */
const Mascot = memo(function Mascot({ mood, size, gid }: { mood: Mood; size: number; gid: string }) {
  const eyeY = 55;
  const eyes =
    mood === "sleepy" ? (
      <g stroke="#2a1f5e" strokeWidth="3.4" fill="none" strokeLinecap="round">
        <path d="M27 55 Q36 62 45 55" />
        <path d="M55 55 Q64 62 73 55" />
      </g>
    ) : mood === "cheer" ? (
      <g stroke="#2a1f5e" strokeWidth="3.6" fill="none" strokeLinecap="round">
        <path d="M27 58 Q36 46 45 58" />
        <path d="M55 58 Q64 46 73 58" />
      </g>
    ) : (
      <g className="eye">
        <circle cx="36" cy={eyeY} r={mood === "wow" ? 11.5 : 10} fill="#fff" />
        <circle cx="64" cy={eyeY} r={mood === "wow" ? 11.5 : 10} fill="#fff" />
        <circle cx="37" cy={eyeY + (mood === "sad" ? 2 : 0)} r={mood === "wow" ? 4.5 : 5.8} fill="#2a1f5e" />
        <circle cx="63" cy={eyeY + (mood === "sad" ? 2 : 0)} r={mood === "wow" ? 4.5 : 5.8} fill="#2a1f5e" />
        <circle cx="39" cy={eyeY - 2} r="2" fill="#fff" />
        <circle cx="65" cy={eyeY - 2} r="2" fill="#fff" />
      </g>
    );
  const mouth =
    mood === "cheer" ? (
      <g>
        <path d="M35 66 Q50 90 65 66 Z" fill="#7a1d54" />
        <path d="M42 77 Q50 84 58 77 Q50 73 42 77Z" fill="#ff7aa8" />
      </g>
    ) : mood === "wow" ? (
      <ellipse cx="50" cy="76" rx="6" ry="7.5" fill="#7a1d54" />
    ) : mood === "sad" ? (
      <path d="M40 78 Q50 68 60 78" stroke="#2a1f5e" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    ) : mood === "sleepy" ? (
      <ellipse cx="50" cy="74" rx="4" ry="3" fill="#7a1d54" />
    ) : (
      <path d="M39 68 Q50 82 61 68" stroke="#2a1f5e" strokeWidth="3.6" fill="none" strokeLinecap="round" />
    );
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`mas ${mood}`} aria-hidden="true">
      <defs>
        <radialGradient id={gid} cx=".33" cy=".22" r=".95">
          <stop offset="0" stopColor="#d6bdff" />
          <stop offset=".5" stopColor="#9a6bff" />
          <stop offset="1" stopColor="#6a3fd6" />
        </radialGradient>
      </defs>
      <ellipse cx="50" cy="95" rx="28" ry="4" fill="rgba(0,0,0,.14)" />
      <path d="M50 24 Q50 14 50 9" stroke="#2fc46a" strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="41" cy="9" rx="9" ry="5" fill="#3ddc84" transform="rotate(-24 41 9)" />
      <ellipse cx="60" cy="8" rx="8" ry="4.5" fill="#7bea9c" transform="rotate(22 60 8)" />
      {mood === "cheer" && (
        <g fill="#8a5cf0">
          <circle cx="9" cy="42" r="8" />
          <circle cx="91" cy="42" r="8" />
        </g>
      )}
      <path d="M11 64 C11 38 28 22 50 22 C72 22 89 38 89 64 C89 84 72 92 50 92 C28 92 11 84 11 64Z" fill={`url(#${gid})`} />
      <ellipse cx="31" cy="39" rx="10" ry="5.5" fill="#fff" opacity=".42" transform="rotate(-32 31 39)" />
      <ellipse cx="23" cy="68" rx="5.5" ry="3.4" fill="#ff8fb8" opacity=".75" />
      <ellipse cx="77" cy="68" rx="5.5" ry="3.4" fill="#ff8fb8" opacity=".75" />
      {eyes}
      {mouth}
      {mood === "sad" && <path d="M76 62 Q80 70 76 74 Q72 70 76 62Z" fill="#7cc8ff" />}
      {mood === "sleepy" && (
        <text x="78" y="30" fontSize="16" fill="#fff" fontWeight="700">
          z
        </text>
      )}
    </svg>
  );
});

const BlockCell = ({ color, cls = "" }: { color: number; cls?: string }) => <div className={`blk k${color} ${cls}`} />;

const PieceView = memo(function PieceView({
  piece,
  ts,
  fd,
  fixed,
}: {
  piece: Piece;
  ts: string;
  fd?: string;
  fixed?: boolean;
}) {
  const s = SHAPES[piece.sid];
  const set = new Set(s.cells.map(([r, c]) => r * s.w + c));
  const items: React.ReactNode[] = [];
  for (let i = 0; i < s.w * s.h; i++)
    items.push(
      <div key={i} className="tc">
        {set.has(i) && <BlockCell color={piece.color} />}
      </div>
    );
  return (
    <div
      className="pc"
      style={{ ["--w" as string]: s.w, ["--h" as string]: s.h, ["--ts" as string]: ts, ["--fd" as string]: fd || "0s", animation: fixed ? undefined : undefined } as React.CSSProperties}
    >
      {items}
    </div>
  );
});

interface BoardProps {
  grid: Cell[];
  ghost: Map<number, number>;
  hot: Set<number>;
  pops: Set<number>;
  hint: Set<number>;
  bomb: Set<number>;
  fx: FxBatch[];
  innerRef: React.Ref<HTMLDivElement>;
  aim: boolean;
}
const Board = memo(function Board({ grid, ghost, hot, pops, hint, bomb, fx, innerRef, aim }: BoardProps) {
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < N * N; i++) {
    const v = grid[i];
    const g = ghost.get(i);
    const hn = hint.has(i);
    cells.push(
      <div key={i} className={`cell${v ? " on" : ""}${bomb.has(i) ? " bomb" : ""}`}>
        {v ? (
          <BlockCell color={v} cls={`${hot.has(i) ? "hot" : ""} ${pops.has(i) ? "pop" : ""}`} />
        ) : g ? (
          <BlockCell color={g} cls="ghost" />
        ) : hn ? (
          <BlockCell color={5} cls="hint" />
        ) : null}
      </div>
    );
  }
  return (
    <div className={`grid${aim ? " aim" : ""}`} ref={innerRef} data-grid="1">
      {cells}
      {fx.map((b) =>
        b.cells.map((c) => (
          <div
            key={`${b.id}-${c.i}`}
            className="cell fx"
            style={{
              left: `${(c.i % N) * 12.5}%`,
              top: `${Math.floor(c.i / N) * 12.5}%`,
              ["--d0" as string]: `${c.d}ms`,
            } as React.CSSProperties}
          >
            <BlockCell color={c.color} cls="joy" />
          </div>
        ))
      )}
    </div>
  );
});

function Modal({ children, onClose, label }: { children: React.ReactNode; onClose?: () => void; label: string }) {
  return (
    <div
      className="ov"
      role="dialog"
      aria-label={label}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="mdl">
        {onClose && (
          <button className="x" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

function useCountUp(v: number) {
  const [d, setD] = useState(v);
  const cur = useRef(v);
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const diff = v - cur.current;
      if (Math.abs(diff) < 1) {
        cur.current = v;
        setD(v);
        return;
      }
      cur.current += diff * 0.2;
      setD(Math.round(cur.current));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return d;
}
function useCountdown(active: boolean) {
  const calc = useCallback(() => {
    const n = new Date();
    const m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const s = Math.max(0, Math.floor((m.getTime() - n.getTime()) / 1000));
    return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
  }, []);
  const [t, setT] = useState(() => calc());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setT(calc()), 1000);
    return () => clearInterval(id);
  }, [active, calc]);
  return t;
}

const BUBBLES = Array.from({ length: 14 }, (_, i) => ({
  x: `${(i * 37 + 8) % 96}%`,
  s: `${18 + ((i * 53) % 46)}px`,
  t: `${14 + ((i * 7) % 14)}s`,
  d: `${-((i * 3.3) % 20)}s`,
}));
const PRAISE: string[][] = [
  ["Nice!", "Yay!", "Pop!", "Cool!"],
  ["Great!", "Super!", "Wow!", "Yippee!"],
  ["Awesome!", "Boom!", "Hooray!"],
  ["Amazing!", "Fantastic!", "Whoa!"],
  ["INCREDIBLE!", "SUPERSTAR!", "LEGEND!"],
];
const PRAISE_COL = ["#ff4f9a", "#2e8cf0", "#2fc46a", "#ff8a00", "#a566ff"];
const TIPS = [
  "Fill a whole row to pop it!",
  "Columns pop too!",
  "Pop lines back-to-back for combos!",
  "Stuck? Try a power-up!",
  "Grey blocks can't fit anywhere.",
  "Tap 💣 then pick a spot to blast!",
  "Plan ahead – all 3 pieces!",
];
const LOGO = ["B", "L", "O", "P", "P", "Y"];
const LOGO_COL = ["#ff4f9a", "#ff9a3c", "#ffc700", "#2fc46a", "#2e8cf0", "#a566ff"];
const PRICE = { shuffle: 30, bomb: 45, undo: 25 } as const;
const REVIVE_COST = 40;

/* ================================================================== */
/*  Main component                                                    */
/* ================================================================== */
export interface BloppyProps extends Partial<GameComponentProps> {
  adSlot?: React.ReactNode;
}

export function Bloppy({
  onGameStart,
  onGameEnd,
  onScoreUpdate,
  isPaused,
  onPause,
  onResume,
  adSlot,
}: BloppyProps = {}) {
  const [save, setSave] = useState<Save | null>(null);
  const saveRef = useRef<Save | null>(null);
  const [screen, setScreen] = useState<"home" | "game">("home");
  const [modal, setModal] = useState<ModalKind>(null);
  const [run, setRun] = useState<Run | null>(null);
  const runRef = useRef<Run | null>(null);
  runRef.current = run;
  const [undoSnap, setUndoSnap] = useState<Run | null>(null);
  const runStartTime = useRef<number>(0);

  const [mood, setMood] = useState<Mood>("happy");
  const [bubble, setBubble] = useState<string>("");
  const [praise, setPraise] = useState<{ id: number; text: string; col: string } | null>(null);
  const [pops, setPops] = useState<Set<number>>(new Set());
  const [fx, setFx] = useState<FxBatch[]>([]);
  const [shk, setShk] = useState(false);
  const [drag, setDrag] = useState<{ idx: number; pitch: number } | null>(null);
  const [target, setTarget] = useState<{ r: number; c: number } | null>(null);
  const [nope, setNope] = useState<number>(-1);
  const [hint, setHint] = useState<{ idx: number; r: number; c: number } | null>(null);
  const [bombMode, setBombMode] = useState(false);
  const [bombAt, setBombAt] = useState<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [overInfo, setOverInfo] = useState<{ score: number; best: number; newBest: boolean; bonus: number; mode: Mode; goalDone: boolean; lines: number } | null>(null);
  const [rewardGot, setRewardGot] = useState<Reward | null>(null);
  const [coinBump, setCoinBump] = useState(0);
  const [scoreBump, setScoreBump] = useState(0);

  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return !!(
      document.fullscreenElement ||
      (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
    );
  });
  const [isMobileView, setIsMobileView] = useState<boolean>(() => checkIsMobile());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => typeof window !== "undefined" && window.innerHeight > window.innerWidth);
  const [showPcSideAds, setShowPcSideAds] = useState<boolean>(false);

  const gridRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ idx: number; pitch: number; lift: number; w: number; h: number; x: number; y: number } | null>(null);
  const targetRef = useRef<{ r: number; c: number } | null>(null);
  const parts = useRef<Particle[]>([]);
  const raf = useRef(0);
  const timers = useRef<number[]>([]);
  const idc = useRef(1);
  const prevLevel = useRef(1);
  const overTimer = useRef(false);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
  }, []);
  useEffect(() => {
    const t = timers.current;
    return () => {
      t.forEach(clearTimeout);
      cancelAnimationFrame(raf.current);
    };
  }, []);

  const updateSave = useCallback((fn: (s: Save) => Save) => setSave((s) => (s ? fn(s) : s)), []);

  /* ---- sync external pause ---- */
  useEffect(() => {
    if (isPaused === undefined) return;
    if (isPaused && screen === "game" && modal === null) {
      setModal("pause");
    } else if (!isPaused && modal === "pause") {
      setModal(null);
    }
  }, [isPaused, screen, modal]);

  /* ---- load / persist ---- */
  useEffect(() => {
    const s = loadSave();
    saveRef.current = s;
    prevLevel.current = s.level;
    setSave(s);
    try {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap";
      document.head.appendChild(l);
    } catch {
      /* ignore */
    }
    if (!s.seenHelp) later(() => setModal("help"), 400);
    else if (s.lastClaim !== todayStr()) later(() => setModal("reward"), 700);
  }, [later]);

  useEffect(() => {
    saveRef.current = save;
    if (!save) return;
    OPTS.sound = save.opts.sound;
    OPTS.haptic = save.opts.haptic;
    OPTS.fx = save.opts.fx;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      /* ignore */
    }
  }, [save]);

  useEffect(() => {
    const f = () => {
      if (!document.hidden) updateSave(ensureDay);
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [updateSave]);

  /* ---- fullscreen & layout observer ---- */
  useEffect(() => {
    const updateMetrics = () => {
      const isFs = typeof document !== "undefined" && !!(
        document.fullscreenElement ||
        (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
      );
      const mobile = checkIsMobile();
      const port = typeof window !== "undefined" && window.innerHeight > window.innerWidth;
      setIsFullscreen(isFs);
      setIsMobileView(mobile);
      setIsPortrait(port);

      if (isFs && !mobile) {
        const remainingW = window.innerWidth - 600;
        setShowPcSideAds(remainingW >= 340);
      } else {
        setShowPcSideAds(false);
      }
    };

    updateMetrics();
    const handleFsChange = () => {
      updateMetrics();
      setTimeout(updateMetrics, 120);
    };
    const handleResize = () => updateMetrics();

    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);

    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, []);

  const toggleFs = useCallback(() => {
    const el = rootRef.current || document.documentElement;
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

  const pushToast = useCallback(
    (emoji: string, title: string, sub: string) => {
      const id = idc.current++;
      setToasts((t) => [...t.slice(-2), { id, emoji, title, sub }]);
      later(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
    },
    [later]
  );

  /* ---- level-up + sticker watchers ---- */
  useEffect(() => {
    if (!save) return;
    if (save.level > prevLevel.current) {
      pushToast("🎉", `Level ${save.level}!`, "+25 coins");
      sfx.win();
      burstConfetti(60);
    }
    prevLevel.current = save.level;
    const fresh = STICKERS.filter((s) => !save.stickers.includes(s.id) && s.test(save));
    if (fresh.length) {
      updateSave((s) => ({ ...s, stickers: [...s.stickers, ...fresh.map((f) => f.id)], coins: s.coins + 15 * fresh.length }));
      fresh.forEach((f, i) => later(() => pushToast(f.emoji, `New sticker: ${f.name}!`, "+15 coins"), i * 600));
      sfx.coin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save?.level, save?.best, save?.streak, save?.stats]);

  /* ---- particles ---- */
  const loop = useCallback(() => {
    const cv = cvRef.current;
    const root = rootRef.current;
    if (!cv || !root) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const dt = 1 / 60;
    const ps = parts.current;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.vy += 700 * dt;
      p.vx *= 0.992;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const a = Math.min(1, (1 - p.life / p.max) * 2);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 0) ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      else if (p.kind === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, 6.283);
        ctx.fill();
      } else {
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? p.size * 0.22 : p.size * 0.55;
          const an = (k * Math.PI) / 5 - Math.PI / 2;
          ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (ps.length) raf.current = requestAnimationFrame(loop);
    else {
      raf.current = 0;
      ctx.clearRect(0, 0, w, h);
    }
  }, []);

  const emit = useCallback(
    (cx: number, cy: number, color: string, n: number, speed = 320) => {
      const root = rootRef.current;
      if (!root) return;
      const rc = root.getBoundingClientRect();
      const cnt = OPTS.fx ? n : Math.ceil(n / 3);
      for (let i = 0; i < cnt; i++) {
        if (parts.current.length > 420) break;
        const a = Math.random() * 6.283;
        const s = speed * (0.35 + Math.random() * 0.8);
        parts.current.push({
          x: cx - rc.left,
          y: cy - rc.top,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 140,
          life: 0,
          max: 0.7 + Math.random() * 0.6,
          size: 6 + Math.random() * 9,
          color,
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 14,
          kind: ((Math.random() * 3) | 0) as 0 | 1 | 2,
        });
      }
      if (!raf.current) raf.current = requestAnimationFrame(loop);
    },
    [loop]
  );

  const burstConfetti = useCallback(
    (n: number) => {
      const root = rootRef.current;
      if (!root) return;
      const rc = root.getBoundingClientRect();
      const cols = ["#ff4f9a", "#ffc700", "#2fc46a", "#2ec5f0", "#a566ff", "#ff8a00"];
      for (let i = 0; i < n; i++) {
        if (parts.current.length > 420) break;
        parts.current.push({
          x: Math.random() * rc.width,
          y: -10 - Math.random() * 60,
          vx: (Math.random() - 0.5) * 200,
          vy: 60 + Math.random() * 240,
          life: 0,
          max: 1.6 + Math.random() * 1.2,
          size: 8 + Math.random() * 9,
          color: cols[(Math.random() * cols.length) | 0],
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 12,
          kind: ((Math.random() * 3) | 0) as 0 | 1 | 2,
        });
      }
      if (!raf.current) raf.current = requestAnimationFrame(loop);
    },
    [loop]
  );

  const say = useCallback(
    (text: string, ms = 2600) => {
      setBubble(text);
      later(() => setBubble((b) => (b === text ? "" : b)), ms);
    },
    [later]
  );
  const setMoodFor = useCallback(
    (m: Mood, ms = 1500) => {
      setMood(m);
      later(() => setMood((cur) => (cur === m ? "happy" : cur)), ms);
    },
    [later]
  );

  /* ================================================================ */
  /*  Game actions                                                    */
  /* ================================================================ */
  const theme = useMemo(() => THEMES.find((t) => t.id === save?.theme) || THEMES[0], [save?.theme]);

  const startGame = useCallback(
    (mode: Mode, resume = false) => {
      const s = saveRef.current;
      if (!s) return;
      ac();
      sfx.tap();
      overTimer.current = false;
      runStartTime.current = Date.now();
      onGameStart?.();

      let r: Run;
      if (mode === "classic" && resume && s.run && !s.run.over) {
        r = { ...s.run };
      } else if (mode === "daily") {
        const seed = hashStr(todayStr());
        const rnd = mulberry(seed);
        const grid: Cell[] = new Array(N * N).fill(0);
        const n = 12 + Math.floor(rnd() * 6);
        for (let k = 0; k < n; k++) grid[(2 + Math.floor(rnd() * 6)) * N + Math.floor(rnd() * N)] = 1 + Math.floor(rnd() * 8);
        r = {
          mode, grid, hand: makeHand(grid, mulberry(seed + 1)), score: 0, combo: 0, maxCombo: 0, lines: 0, moves: 0, hands: 1, coins: 0,
          revived: false, over: false, goal: 8 + Math.floor(rnd() * 5), goalDone: s.daily.done, seed,
        };
      } else {
        const grid: Cell[] = new Array(N * N).fill(0);
        r = {
          mode, grid, hand: makeHand(grid, Math.random), score: 0, combo: 0, maxCombo: 0, lines: 0, moves: 0, hands: 1, coins: 0,
          revived: false, over: false, goal: 0, goalDone: false, seed: 0,
        };
      }
      runRef.current = r;
      setRun(r);
      setUndoSnap(null);
      setBombMode(false);
      setHint(null);
      setOverInfo(null);
      setFx([]);
      setPops(new Set());
      setMood("happy");
      setScreen("game");
      setModal(null);
      say(mode === "daily" ? `Pop ${r.goal} lines today!` : r.moves ? "Welcome back!" : "Let's pop some blocks!");
    },
    [say, onGameStart]
  );

  const finishRun = useCallback(
    (r: Run) => {
      if (overTimer.current) return;
      overTimer.current = true;
      setMood("sad");
      sfx.over();
      vib([60, 40, 60]);
      later(() => {
        const s = saveRef.current;
        if (!s) return;
        const bonus = Math.min(40, Math.floor(r.score / 250));
        const prevBest = r.mode === "classic" ? s.best : s.daily.best;
        const newBest = r.score > prevBest && prevBest > 0;
        setOverInfo({ score: r.score, best: Math.max(prevBest, r.score), newBest, bonus, mode: r.mode, goalDone: r.goalDone, lines: r.lines });

        // Dispatch HRSH standard GameResult
        onGameEnd?.({
          gameId: "bloppy",
          mode: r.mode,
          score: r.score,
          won: r.mode === "daily" ? r.goalDone : r.score > 0,
          duration: Math.max(1, Math.round((Date.now() - (runStartTime.current || Date.now())) / 1000)),
          moves: r.moves,
          personalBest: newBest,
          data: { lines: r.lines, maxCombo: r.maxCombo, level: s.level },
          timestamp: Date.now(),
          outcome: (r.mode === "daily" && r.goalDone) || r.score > 0 ? "won" : "finished",
          primaryMetric: { type: "score", value: r.score, formatted: r.score.toLocaleString() },
        });

        updateSave((x) => {
          let n: Save = { ...x, coins: x.coins + bonus, run: null };
          if (r.mode === "classic") n.best = Math.max(n.best, r.score);
          else n.daily = { ...n.daily, best: Math.max(n.daily.best, r.score) };
          n = recordEv(n, { games: 1, score: r.score });
          return n;
        });
        setModal("over");
        if (newBest) {
          burstConfetti(80);
          sfx.win();
        }
      }, 1000);
    },
    [later, updateSave, burstConfetti, onGameEnd]
  );

  const place = useCallback(
    (idx: number, r0: number, c0: number) => {
      const r = runRef.current;
      if (!r || r.over) return;
      const piece = r.hand[idx];
      if (!piece) return;
      const sh = SHAPES[piece.sid];
      if (!fits(r.grid, sh, r0, c0)) return;
      setUndoSnap(r);
      setHint(null);
      const grid = r.grid.slice();
      const placed: number[] = [];
      for (const [a, b] of sh.cells) {
        const i = (r0 + a) * N + c0 + b;
        grid[i] = piece.color;
        placed.push(i);
      }
      const { rows, cols } = findLines(grid);
      const clearIdx = new Set<number>();
      rows.forEach((rw) => {
        for (let j = 0; j < N; j++) clearIdx.add(rw * N + j);
      });
      cols.forEach((cl) => {
        for (let j = 0; j < N; j++) clearIdx.add(j * N + cl);
      });
      const lines = rows.length + cols.length;
      const pr = r0 + (sh.h - 1) / 2;
      const pc = c0 + (sh.w - 1) / 2;
      const fxCells = [...clearIdx].map((i) => ({
        i,
        color: grid[i],
        d: Math.min(380, Math.hypot(Math.floor(i / N) - pr, (i % N) - pc) * 45),
      }));
      clearIdx.forEach((i) => (grid[i] = 0));
      const combo = lines > 0 ? r.combo + 1 : 0;
      const perfect = lines > 0 && grid.every((v) => !v);
      const pts = sh.cells.length + (lines ? 10 * lines * lines + (combo > 1 ? (combo - 1) * 10 : 0) : 0) + (perfect ? 150 : 0);
      let hand = r.hand.slice();
      hand[idx] = null;
      let hands = r.hands;
      if (hand.every((h) => !h)) {
        hand = makeHand(grid, r.mode === "daily" ? mulberry(r.seed + r.hands * 7919 + r.moves) : Math.random);
        hands++;
      }
      const totalLines = r.lines + lines;
      const goalDone = r.goalDone || (r.mode === "daily" && totalLines >= r.goal);
      const gain = lines * 2 + (perfect ? 25 : 0);
      const nr: Run = {
        ...r, grid, hand, hands, score: r.score + pts, combo, maxCombo: Math.max(r.maxCombo, combo), lines: totalLines,
        moves: r.moves + 1, goalDone, coins: r.coins + gain,
      };
      runRef.current = nr;
      setRun(nr);
      setScoreBump((x) => x + 1);
      onScoreUpdate?.(nr.score);

      /* feedback */
      const g = gridRef.current?.getBoundingClientRect();
      const pitch = g ? g.width / N : 0;
      const cx = (i: number) => (g ? g.left + ((i % N) + 0.5) * pitch : 0);
      const cy = (i: number) => (g ? g.top + (Math.floor(i / N) + 0.5) * pitch : 0);
      setPops(new Set(placed));
      later(() => setPops(new Set()), 420);
      vib(lines ? [18, 30, 18] : 10);
      if (lines) {
        const id = idc.current++;
        setFx((f) => [...f, { id, cells: fxCells }]);
        later(() => setFx((f) => f.filter((x) => x.id !== id)), 1200);
        const palHex = theme.pal;
        fxCells.forEach((c) => emit(cx(c.i), cy(c.i), palHex[(c.color - 1) % 8], 2 + lines));
        sfx.clear(lines, combo);
        const text = perfect ? "PERFECT!!" : combo >= 3 ? `COMBO x${combo}!` : PRAISE[Math.min(lines, 5) - 1][Math.floor(Math.random() * PRAISE[Math.min(lines, 5) - 1].length)];
        const col = PRAISE_COL[Math.min(perfect ? 4 : Math.max(lines - 1, combo >= 3 ? 3 : 0), 4)];
        setPraise({ id: idc.current++, text, col });
        later(() => setPraise(null), 1200);
        setMoodFor(lines >= 3 || perfect ? "wow" : "cheer", 1400);
        if (lines >= 3 || perfect) {
          setShk(true);
          later(() => setShk(false), 480);
        }
        if (perfect) burstConfetti(50);
        setCoinBump((x) => x + 1);
      } else {
        sfx.place();
      }
      if (lines >= 2 && Math.random() < 0.5) say(["Wheee!", "You're a star!", "So good!", "Pop pop pop!"][Math.floor(Math.random() * 4)], 1800);

      /* save progress */
      updateSave((s) => {
        let n = recordEv(s, { lines, blocks: 1, combo, score: nr.score });
        n = addXp({ ...n, coins: n.coins + gain }, Math.max(1, Math.round(pts / 3)));
        if (nr.mode === "daily" && nr.goalDone && !r.goalDone && !n.daily.done) {
          n = { ...n, daily: { ...n.daily, done: true }, coins: n.coins + 60, stats: { ...n.stats, daily: n.stats.daily + 1 } };
        }
        if (nr.mode === "classic") n = { ...n, run: nr, best: n.best };
        return n;
      });
      if (nr.mode === "daily" && nr.goalDone && !r.goalDone && !saveRef.current?.daily.done) {
        later(() => {
          setModal("win");
          sfx.win();
          burstConfetti(90);
        }, 700);
      }

      /* game over? */
      if (!nr.hand.some((p) => p && canPlace(nr.grid, SHAPES[p.sid]))) {
        const ended = { ...nr, over: true };
        runRef.current = ended;
        setRun(ended);
        finishRun(ended);
      }
    },
    [later, emit, theme, say, setMoodFor, updateSave, burstConfetti, finishRun, onScoreUpdate]
  );
  const placeRef = useRef(place);
  placeRef.current = place;

  /* ---- power-ups ---- */
  const spend = useCallback(
    (kind: "shuffle" | "bomb" | "undo"): boolean => {
      const s = saveRef.current;
      if (!s) return false;
      if (s.inv[kind] > 0) {
        updateSave((x) => recordEv({ ...x, inv: { ...x.inv, [kind]: x.inv[kind] - 1 } }, { power: 1 }));
        return true;
      }
      if (s.coins >= PRICE[kind]) {
        updateSave((x) => recordEv({ ...x, coins: x.coins - PRICE[kind] }, { power: 1 }));
        sfx.coin();
        return true;
      }
      pushToast("🪙", "Not enough coins", "Pop lines or claim your daily gift!");
      sfx.bad();
      return false;
    },
    [updateSave, pushToast]
  );
  const doShuffle = () => {
    const r = runRef.current;
    if (!r || r.over || !spend("shuffle")) return;
    setUndoSnap(r);
    const nr = { ...r, hand: makeHand(r.grid, r.mode === "daily" ? mulberry(r.seed + r.moves * 31 + 5) : Math.random) };
    runRef.current = nr;
    setRun(nr);
    setHint(null);
    sfx.power();
    vib(20);
    setMoodFor("wow", 900);
    say("Shuffle-shuffle!", 1400);
  };
  const doUndo = () => {
    const r = runRef.current;
    if (!r || r.over || !undoSnap) {
      sfx.bad();
      pushToast("↩️", "Nothing to undo yet", "Make a move first!");
      return;
    }
    if (!spend("undo")) return;
    runRef.current = undoSnap;
    setRun(undoSnap);
    if (undoSnap.mode === "classic") updateSave((s) => ({ ...s, run: undoSnap }));
    setUndoSnap(null);
    setHint(null);
    sfx.power();
    say("Oops! Fixed it.", 1400);
  };
  const toggleBomb = () => {
    const r = runRef.current;
    if (!r || r.over) return;
    sfx.tap();
    if (bombMode) {
      setBombMode(false);
      setBombAt(null);
      return;
    }
    const s = saveRef.current;
    if (s && s.inv.bomb <= 0 && s.coins < PRICE.bomb) {
      pushToast("🪙", "Not enough coins", "Pop lines or claim your daily gift!");
      sfx.bad();
      return;
    }
    setBombMode(true);
    say("Tap a spot to blast!", 2500);
  };
  const detonate = (i: number) => {
    const r = runRef.current;
    if (!r || r.over) return;
    setBombMode(false);
    setBombAt(null);
    if (!spend("bomb")) return;
    setUndoSnap(r);
    const grid = r.grid.slice();
    const rr = Math.floor(i / N);
    const cc = i % N;
    const cells: { i: number; color: number; d: number }[] = [];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const y = rr + a;
        const x = cc + b;
        if (y < 0 || x < 0 || y >= N || x >= N) continue;
        const k = y * N + x;
        if (grid[k]) {
          cells.push({ i: k, color: grid[k], d: (Math.abs(a) + Math.abs(b)) * 40 });
          grid[k] = 0;
        }
      }
    const pts = cells.length * 5;
    const nr = { ...r, grid, score: r.score + pts, combo: 0 };
    runRef.current = nr;
    setRun(nr);
    if (r.mode === "classic") updateSave((s) => ({ ...s, run: nr }));
    const g = gridRef.current?.getBoundingClientRect();
    if (g) {
      const p = g.width / N;
      cells.forEach((c) => emit(g.left + ((c.i % N) + 0.5) * p, g.top + (Math.floor(c.i / N) + 0.5) * p, theme.pal[(c.color - 1) % 8], 6, 380));
      emit(g.left + (cc + 0.5) * p, g.top + (rr + 0.5) * p, "#ffb020", 18, 460);
    }
    const id = idc.current++;
    setFx((f) => [...f, { id, cells }]);
    later(() => setFx((f) => f.filter((x) => x.id !== id)), 1200);
    sfx.boom();
    vib([40, 30, 40]);
    setShk(true);
    later(() => setShk(false), 480);
    setPraise({ id: idc.current++, text: "BOOM!", col: "#ff8a00" });
    later(() => setPraise(null), 1200);
    setMoodFor("wow", 1200);
  };
  const revive = () => {
    const s = saveRef.current;
    const r = runRef.current;
    if (!s || !r) return;
    if (s.coins < REVIVE_COST) {
      pushToast("🪙", "Not enough coins", `Rescue costs ${REVIVE_COST}`);
      sfx.bad();
      return;
    }
    updateSave((x) => ({ ...x, coins: x.coins - REVIVE_COST }));
    const grid = r.grid.slice();
    const rc = Array.from({ length: N }, (_, k) => ({ k, n: 0 }));
    const cc = Array.from({ length: N }, (_, k) => ({ k, n: 0 }));
    for (let a = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        if (grid[a * N + b]) {
          rc[a].n++;
          cc[b].n++;
        }
    const clr: { i: number; color: number; d: number }[] = [];
    const mark = (i: number) => {
      if (grid[i]) {
        clr.push({ i, color: grid[i], d: clr.length * 8 });
        grid[i] = 0;
      }
    };
    rc.sort((a, b) => b.n - a.n).slice(0, 2).forEach((x) => { for (let j = 0; j < N; j++) mark(x.k * N + j); });
    cc.sort((a, b) => b.n - a.n).slice(0, 2).forEach((x) => { for (let j = 0; j < N; j++) mark(j * N + x.k); });
    const nr: Run = { ...r, grid, hand: makeHand(grid, Math.random), over: false, revived: true, combo: 0 };
    runRef.current = nr;
    setRun(nr);
    overTimer.current = false;
    const id = idc.current++;
    setFx((f) => [...f, { id, cells: clr }]);
    later(() => setFx((f) => f.filter((x) => x.id !== id)), 1200);
    setModal(null);
    setMood("cheer");
    sfx.power();
    burstConfetti(40);
    say("Second chance!", 2000);
    updateSave((x) => (nr.mode === "classic" ? { ...x, run: nr } : x));
  };

  /* ---- idle hint ---- */
  useEffect(() => {
    if (screen !== "game" || modal || !run || run.over || drag || bombMode) return;
    const id = window.setTimeout(() => {
      const h = findHint(run.grid, run.hand);
      if (h) setHint({ idx: h.idx, r: h.r, c: h.c });
      setMood("sleepy");
      say(TIPS[Math.floor(Math.random() * TIPS.length)], 3500);
    }, 9000);
    return () => clearTimeout(id);
  }, [screen, modal, run, drag, bombMode, say]);

  /* ---- drag handling ---- */
  const onSlotDown = (idx: number, e: React.PointerEvent<HTMLDivElement>) => {
    const r = runRef.current;
    if (!r || r.over || modal || bombMode) return;
    const p = r.hand[idx];
    const g = gridRef.current;
    if (!p || !g) return;
    e.preventDefault();
    ac();
    const gr = g.getBoundingClientRect();
    const pitch = gr.width / N;
    const sh = SHAPES[p.sid];
    const lift = e.pointerType === "mouse" ? pitch * 0.6 : pitch * 2.1;
    dragRef.current = { idx, pitch, lift, w: sh.w, h: sh.h, x: e.clientX, y: e.clientY };
    targetRef.current = null;
    setDrag({ idx, pitch });
    setTarget(null);
    setHint(null);
    setMood("happy");
    sfx.pick();
    vib(6);
  };
  useLayoutEffect(() => {
    const d = dragRef.current;
    const el = floatRef.current;
    if (drag && d && el) el.style.transform = `translate(${d.x - (d.w * d.pitch) / 2}px,${d.y - (d.h * d.pitch) / 2 - d.lift}px)`;
  }, [drag]);
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      const r = runRef.current;
      const g = gridRef.current;
      if (!d || !r || !g) return;
      e.preventDefault();
      d.x = e.clientX;
      d.y = e.clientY;
      const left = e.clientX - (d.w * d.pitch) / 2;
      const top = e.clientY - (d.h * d.pitch) / 2 - d.lift;
      if (floatRef.current) floatRef.current.style.transform = `translate(${left}px,${top}px)`;
      const gr = g.getBoundingClientRect();
      const piece = r.hand[d.idx];
      if (!piece) return;
      const t = snapTarget(r.grid, SHAPES[piece.sid], (top - gr.top) / d.pitch, (left - gr.left) / d.pitch);
      const prev = targetRef.current;
      if ((t?.r ?? -1) !== (prev?.r ?? -1) || (t?.c ?? -1) !== (prev?.c ?? -1)) {
        targetRef.current = t;
        setTarget(t);
        if (t) vib(3);
      }
    };
    const up = () => {
      const d = dragRef.current;
      const t = targetRef.current;
      dragRef.current = null;
      targetRef.current = null;
      setDrag(null);
      setTarget(null);
      if (d && t) placeRef.current(d.idx, t.r, t.c);
      else if (d) {
        sfx.bad();
        setNope(d.idx);
        later(() => setNope(-1), 420);
      }
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [drag, later]);

  /* ---- bomb aiming ---- */
  const cellFromEvent = (e: React.PointerEvent): number | null => {
    const g = gridRef.current?.getBoundingClientRect();
    if (!g) return null;
    const c = Math.floor(((e.clientX - g.left) / g.width) * N);
    const r = Math.floor(((e.clientY - g.top) / g.height) * N);
    if (c < 0 || r < 0 || c >= N || r >= N) return null;
    return r * N + c;
  };
  const onGridDown = (e: React.PointerEvent) => {
    if (!bombMode) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setBombAt(cellFromEvent(e));
  };
  const onGridMove = (e: React.PointerEvent) => {
    if (bombMode && e.buttons) setBombAt(cellFromEvent(e));
  };
  const onGridUp = (e: React.PointerEvent) => {
    if (!bombMode) return;
    const i = cellFromEvent(e);
    if (i !== null) detonate(i);
    else setBombAt(null);
  };

  /* ---- keyboard ---- */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && screen === "game" && !modal) {
        onPause?.();
        setModal("pause");
      } else if (e.key === "Escape" && modal === "pause") {
        onResume?.();
        setModal(null);
      } else if (e.key === "f" || e.key === "F") {
        toggleFs();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [screen, modal, onPause, onResume, toggleFs]);

  /* ---- rewards / quests / shop ---- */
  const claimReward = () => {
    const s = saveRef.current;
    if (!s || s.lastClaim === todayStr()) return;
    const ns = s.lastClaim === yesterdayStr() ? s.streak + 1 : 1;
    const r = REWARDS[(ns - 1) % 7];
    updateSave((x) => ({
      ...x,
      streak: ns,
      lastClaim: todayStr(),
      coins: x.coins + r.coins,
      inv: { shuffle: x.inv.shuffle + r.shuffle, bomb: x.inv.bomb + r.bomb, undo: x.inv.undo + r.undo },
    }));
    setRewardGot(r);
    setCoinBump((x) => x + 1);
    sfx.win();
    burstConfetti(70);
  };
  const claimQuest = (id: string) => {
    const s = saveRef.current;
    const q = s?.quests.list.find((x) => x.id === id);
    const def = QUEST_DEFS.find((x) => x.id === id);
    if (!s || !q || !def || q.claimed || q.p < q.n) return;
    updateSave((x) =>
      addXp(
        { ...x, coins: x.coins + def.reward, quests: { ...x.quests, list: x.quests.list.map((z) => (z.id === id ? { ...z, claimed: true } : z)) } },
        20
      )
    );
    sfx.coin();
    setCoinBump((x) => x + 1);
    pushToast("🪙", `+${def.reward} coins!`, "Quest complete");
  };
  const buyItem = (kind: "shuffle" | "bomb" | "undo") => {
    const s = saveRef.current;
    if (!s) return;
    if (s.coins < PRICE[kind]) {
      sfx.bad();
      pushToast("🪙", "Not enough coins", "Keep popping!");
      return;
    }
    updateSave((x) => ({ ...x, coins: x.coins - PRICE[kind], inv: { ...x.inv, [kind]: x.inv[kind] + 1 } }));
    sfx.coin();
  };
  const buyTheme = (t: Theme) => {
    const s = saveRef.current;
    if (!s) return;
    if (s.themes.includes(t.id)) {
      updateSave((x) => ({ ...x, theme: t.id }));
      sfx.tap();
      return;
    }
    if (s.coins < t.cost) {
      sfx.bad();
      pushToast("🪙", "Not enough coins", `${t.name} costs ${t.cost}`);
      return;
    }
    updateSave((x) => ({ ...x, coins: x.coins - t.cost, themes: [...x.themes, t.id], theme: t.id }));
    sfx.win();
    burstConfetti(40);
  };
  const share = async () => {
    const text = `I scored ${fmt(overInfo?.score ?? 0)} in Bloppy! Can you beat me? 🟣`;
    try {
      if (navigator.share) await navigator.share({ title: "Bloppy", text, url: location.href });
      else {
        await navigator.clipboard.writeText(`${text} ${location.href}`);
        pushToast("📋", "Copied!", "Paste it to a friend");
      }
    } catch {
      /* cancelled */
    }
  };
  const toggleOpt = (k: "sound" | "haptic" | "fx") => {
    updateSave((s) => ({ ...s, opts: { ...s.opts, [k]: !s.opts[k] } }));
    sfx.tap();
  };
  const closeModal = () => {
    if (modal === "help") updateSave((s) => ({ ...s, seenHelp: true }));
    if (modal === "help" && saveRef.current && saveRef.current.lastClaim !== todayStr() && screen === "home") {
      setModal(null);
      later(() => setModal("reward"), 350);
      return;
    }
    setModal(null);
    setRewardGot(null);
  };

  /* ================================================================ */
  /*  Derived                                                         */
  /* ================================================================ */
  const score = useCountUp(run?.score ?? 0);
  const ghostInfo = useMemo(() => {
    const ghost = new Map<number, number>();
    const hot = new Set<number>();
    if (!drag || !target || !run) return { ghost, hot };
    const p = run.hand[drag.idx];
    if (!p) return { ghost, hot };
    const sh = SHAPES[p.sid];
    const g = run.grid.slice();
    sh.cells.forEach(([a, b]) => {
      const i = (target.r + a) * N + target.c + b;
      ghost.set(i, p.color);
      g[i] = p.color;
    });
    const { rows, cols } = findLines(g);
    rows.forEach((r) => { for (let j = 0; j < N; j++) hot.add(r * N + j); });
    cols.forEach((c) => { for (let j = 0; j < N; j++) hot.add(j * N + c); });
    return { ghost, hot };
  }, [drag, target, run]);
  const hintSet = useMemo(() => {
    const s = new Set<number>();
    if (hint && run) {
      const p = run.hand[hint.idx];
      if (p) SHAPES[p.sid].cells.forEach(([a, b]) => s.add((hint.r + a) * N + hint.c + b));
    }
    return s;
  }, [hint, run]);
  const bombSet = useMemo(() => {
    const s = new Set<number>();
    if (bombMode && bombAt !== null) {
      const r = Math.floor(bombAt / N);
      const c = bombAt % N;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) if (r + a >= 0 && r + a < N && c + b >= 0 && c + b < N) s.add((r + a) * N + c + b);
    }
    return s;
  }, [bombMode, bombAt]);
  const dead = useMemo(() => (run ? run.hand.map((p) => !!p && !canPlace(run.grid, SHAPES[p.sid])) : []), [run]);
  const cd = useCountdown(screen === "home" || modal === "reward");

  if (!save) return <div className="bp" style={themeVars(THEMES[0])}><style>{CSS}</style></div>;

  const claimable = save.lastClaim !== todayStr();
  const vs = validStreak(save);
  const unclaimedQuests = save.quests.list.filter((q) => !q.claimed && q.p >= q.n).length;
  const dailyDone = save.daily.done;
  const xpPct = Math.min(100, (save.xp / needXp(save.level)) * 100);
  const rootCls = `bp${save.opts.fx ? "" : " nofx"}`;

  const defaultAd = (
    <AdSenseUnit
      slot="8886277242"
      format="auto"
      responsive={true}
      className="bs-mobile-ad"
      label="Advertisement"
    />
  );

  /* ---------------- render pieces ---------------- */
  const coinChip = (
    <span key={coinBump} className={`chip${coinBump ? " bump" : ""}`} aria-label={`${save.coins} coins`}>
      🪙 {fmt(save.coins)}
    </span>
  );

  const renderHome = () => (
    <div className="home">
      <div className="in">
        <div className="hrow">
          <span className="chip">🔥 {vs}</span>
          {coinChip}
          <div className="grp" style={{ display: "flex", gap: 6 }}>
            <button className="ibtn" aria-label="Fullscreen" onClick={toggleFs}>⛶</button>
            <button className="ibtn" aria-label="Settings" onClick={() => { sfx.tap(); setModal("settings"); }}>⚙️</button>
          </div>
        </div>
        <h1 className="lg" aria-label="Bloppy">
          {LOGO.map((l, i) => (
            <span key={i} style={{ ["--lc" as string]: LOGO_COL[i], ["--i" as string]: i } as React.CSSProperties}>{l}</span>
          ))}
        </h1>
        <div className="tag">BLOCK POP!</div>
        <Mascot mood="cheer" size={Math.min(170, typeof window !== "undefined" ? window.innerHeight * 0.2 : 150)} gid="mgH" />
        <span className="chip">👑 Best {fmt(save.best)}</span>
        <div className="stack" style={{ width: "100%", margin: 0, gap: 12 }}>
          {save.run && save.run.moves > 0 ? (
            <>
              <button className="big green pulse" onClick={() => startGame("classic", true)}>▶ CONTINUE</button>
              <button className="big blue sm" onClick={() => startGame("classic")}>✨ New game</button>
            </>
          ) : (
            <button className="big green pulse" onClick={() => startGame("classic")}>▶ PLAY</button>
          )}
          <button className={`dcard${dailyDone ? " done" : ""}`} onClick={() => startGame("daily")}>
            <i>{dailyDone ? "🏆" : "🎯"}</i>
            <span>
              <b>Daily Challenge</b>
              <small>{dailyDone ? "Done! Play again for fun" : "New puzzle every day · +60 🪙"}</small>
            </span>
          </button>
        </div>
        <div className="icons">
          <button onClick={() => { sfx.tap(); setModal("reward"); }}><i>🎁</i>Gift{claimable && <span className="dot">!</span>}</button>
          <button onClick={() => { sfx.tap(); setModal("quests"); }}><i>📋</i>Quests{unclaimedQuests > 0 && <span className="dot">{unclaimedQuests}</span>}</button>
          <button onClick={() => { sfx.tap(); setModal("stickers"); }}><i>🐾</i>Stickers</button>
          <button onClick={() => { sfx.tap(); setModal("shop"); }}><i>🛍️</i>Shop</button>
        </div>
        <div className="xpbar" aria-label={`Level ${save.level}`}>
          <b style={{ width: `${xpPct}%` }} />
          <span>⭐ Level {save.level} · {save.xp}/{needXp(save.level)}</span>
        </div>
        <button className="big gray sm" style={{ width: "auto", padding: "8px 18px" }} onClick={() => { sfx.tap(); setModal("help"); }}>How to play</button>
        <div className="adbox">{adSlot || defaultAd}</div>
      </div>
    </div>
  );

  const traySize = (p: Piece) => {
    const s = SHAPES[p.sid];
    return `calc(var(--cs) * ${Math.min(0.72, 2.4 / Math.max(s.w, s.h)).toFixed(3)})`;
  };

  const renderGame = () => {
    if (!run) return null;
    const dragPiece = drag ? run.hand[drag.idx] : null;
    const goalPct = run.mode === "daily" ? Math.min(100, (run.lines / run.goal) * 100) : 0;
    return (
      <div className="game" style={{ ["--ms" as string]: "58px" } as React.CSSProperties}>
        <div className="hdr">
          <div className="grp">
            <button className="ibtn" aria-label="Pause" onClick={() => { sfx.tap(); onPause?.(); setModal("pause"); }}>⏸️</button>
            <span className="chip">{run.mode === "daily" ? "🎯 Daily" : `👑 ${fmt(Math.max(save.best, run.score))}`}</span>
          </div>
          <div className="grp">
            {coinChip}
            <button className="ibtn" aria-label="Fullscreen" onClick={toggleFs}>⛶</button>
            <button className="ibtn" aria-label={save.opts.sound ? "Mute" : "Unmute"} onClick={() => toggleOpt("sound")}>{save.opts.sound ? "🔊" : "🔇"}</button>
          </div>
        </div>

        <div className="srow">
          <div style={{ position: "relative", flex: "none" }}>
            <Mascot mood={mood} size={62} gid="mgG" />
          </div>
          <div className="sbox">
            <div key={scoreBump} className={`score${scoreBump ? " bump" : ""}`} aria-live="polite">{fmt(score)}</div>
            {bubble && run.combo < 2 ? (
              <div className="say" key={bubble}>💬 {bubble}</div>
            ) : run.mode === "daily" ? (
              <div className="goal"><b style={{ width: `${goalPct}%` }} /><span>{run.goalDone ? "✔ Done!" : `${run.lines}/${run.goal} lines`}</span></div>
            ) : run.combo >= 2 ? (
              <div className="combo">🔥 Combo x{run.combo}</div>
            ) : (
              <div className="goal" style={{ width: "clamp(110px,34vw,170px)" }}>
                <b style={{ width: `${xpPct}%`, background: "linear-gradient(90deg,#3ddc84,#2ec5f0,#a566ff)" }} />
                <span>⭐ Lv {save.level}</span>
              </div>
            )}
          </div>
        </div>

        <div className={`board${shk ? " shk" : ""}`}>
          <div
            style={{ position: "absolute", inset: "2.5%" }}
            onPointerDown={onGridDown}
            onPointerMove={onGridMove}
            onPointerUp={onGridUp}
          >
            <Board
              grid={run.grid}
              ghost={ghostInfo.ghost}
              hot={ghostInfo.hot}
              pops={pops}
              hint={hintSet}
              bomb={bombSet}
              fx={fx}
              innerRef={gridRef}
              aim={bombMode}
            />
          </div>
          {bombMode && <div className="aimtip">💣 Tap a spot!</div>}
          {praise && (
            <div key={praise.id} className="praise" style={{ ["--pc" as string]: praise.col } as React.CSSProperties}>{praise.text}</div>
          )}
        </div>

        <div className="tray">
          {run.hand.map((p, i) => (
            <div
              key={i}
              className={`slot${drag?.idx === i ? " drag" : ""}${nope === i ? " no" : ""}${dead[i] ? " dead" : ""}`}
              onPointerDown={(e) => onSlotDown(i, e)}
              role="button"
              aria-label={p ? `Block piece ${i + 1}` : "Empty"}
            >
              {p && <PieceView piece={p} ts={traySize(p)} fd={`${-i * 0.7}s`} />}
            </div>
          ))}
        </div>

        <div className="pw">
          <button className="pwb" onClick={doShuffle} aria-label="Shuffle pieces">
            <i>🔀</i>Shuffle
            <span className={`n${save.inv.shuffle ? "" : " z"}`}>{save.inv.shuffle || `${PRICE.shuffle}🪙`}</span>
          </button>
          <button className={`pwb${bombMode ? " on" : ""}`} onClick={toggleBomb} aria-label="Bomb">
            <i>💣</i>Bomb
            <span className={`n${save.inv.bomb ? "" : " z"}`}>{save.inv.bomb || `${PRICE.bomb}🪙`}</span>
          </button>
          <button className="pwb" onClick={doUndo} aria-label="Undo">
            <i>↩️</i>Undo
            <span className={`n${save.inv.undo ? "" : " z"}`}>{save.inv.undo || `${PRICE.undo}🪙`}</span>
          </button>
        </div>

        {drag && dragPiece && (
          <div className="fl" ref={floatRef}>
            <PieceView piece={dragPiece} ts={`${drag.pitch}px`} />
          </div>
        )}
      </div>
    );
  };

  /* ---------------- modals ---------------- */
  const renderModal = () => {
    switch (modal) {
      case "help":
        return (
          <Modal label="How to play" onClose={closeModal}>
            <h2>How to play</h2>
            <ul className="steps">
              <li><i>👆</i>Drag a block from the bottom onto the board.</li>
              <li><i>🧩</i>Fill a whole row or column to POP it!</li>
              <li><i>🔥</i>Pop again right away for a COMBO and big points.</li>
              <li><i>💣</i>Stuck? Use Shuffle, Bomb or Undo.</li>
              <li><i>🎁</i>Come back every day for gifts, quests and stickers!</li>
            </ul>
            <button className="big green" onClick={closeModal}>Got it!</button>
          </Modal>
        );
      case "reward": {
        const done = claimable ? vs % 7 : ((save.streak - 1) % 7) + 1;
        return (
          <Modal label="Daily gift" onClose={closeModal}>
            <h2>Daily Gift</h2>
            {rewardGot ? (
              <>
                <div style={{ fontSize: 76, animation: "mjump .5s ease 3" }}>{rewardGot.emoji}</div>
                <p style={{ fontSize: 20, fontWeight: 700 }}>You got {rewardGot.label}!</p>
                <div className="stack"><button className="big green" onClick={closeModal}>Yay!</button></div>
              </>
            ) : (
              <>
                <p>{claimable ? "Open your gift to keep your streak!" : `Come back in ${cd} for the next one!`}</p>
                <div className="cal">
                  {REWARDS.map((r, i) => (
                    <div key={i} className={`day${i < done ? " past" : ""}${claimable && i === done ? " now" : ""}${i === 6 ? " d7" : ""}`}>
                      Day {i + 1}<i>{r.emoji}</i>{r.label}
                    </div>
                  ))}
                </div>
                {claimable ? (
                  <button className="big gold pulse" onClick={claimReward}>🎁 OPEN GIFT</button>
                ) : (
                  <button className="big gray" onClick={closeModal}>See you soon!</button>
                )}
              </>
            )}
          </Modal>
        );
      }
      case "quests":
        return (
          <Modal label="Daily quests" onClose={closeModal}>
            <h2>Today's Quests</h2>
            <p>New quests every day. Finish them for coins!</p>
            {save.quests.list.map((q) => {
              const d = QUEST_DEFS.find((x) => x.id === q.id)!;
              const ok = q.p >= q.n;
              return (
                <div className="q" key={q.id}>
                  <i>{d.emoji}</i>
                  <div className="t">
                    {d.text(q.n)}
                    <div className="bar"><b style={{ width: `${(q.p / q.n) * 100}%` }} /></div>
                  </div>
                  <button disabled={!ok || q.claimed} onClick={() => claimQuest(q.id)}>
                    {q.claimed ? "✔" : ok ? `+${d.reward}🪙` : `${fmt(q.p)}/${fmt(q.n)}`}
                  </button>
                </div>
              );
            })}
          </Modal>
        );
      case "stickers":
        return (
          <Modal label="Sticker book" onClose={closeModal}>
            <h2>Sticker Book</h2>
            <p>{save.stickers.length} of {STICKERS.length} collected</p>
            <div className="sg">
              {STICKERS.map((s) => {
                const got = save.stickers.includes(s.id);
                return (
                  <div key={s.id} className={`stk${got ? "" : " lock"}`}>
                    <i>{s.emoji}</i>
                    <b>{got ? s.name : "???"}</b>
                    <small>{s.how}</small>
                  </div>
                );
              })}
            </div>
          </Modal>
        );
      case "shop":
        return (
          <Modal label="Shop" onClose={closeModal}>
            <h2>Shop</h2>
            <div style={{ marginBottom: 4 }}>{coinChip}</div>
            {(["shuffle", "bomb", "undo"] as const).map((k) => (
              <div className="shopr" key={k}>
                <i>{k === "shuffle" ? "🔀" : k === "bomb" ? "💣" : "↩️"}</i>
                <div className="t">{k[0].toUpperCase() + k.slice(1)}<small>You have {save.inv[k]}</small></div>
                <button className={`mini gold${save.coins < PRICE[k] ? " off" : ""}`} onClick={() => buyItem(k)}>{PRICE[k]} 🪙</button>
              </div>
            ))}
            <h2 style={{ marginTop: 16, fontSize: 24 }}>Themes</h2>
            {THEMES.map((t) => {
              const own = save.themes.includes(t.id);
              return (
                <div className="shopr" key={t.id}>
                  <div className="sw" style={{ background: `linear-gradient(135deg,${t.bg[0]},${t.bg[1]},${t.bg[2]})`, display: "flex", alignItems: "flex-end", gap: 2, padding: 5 }}>
                    {t.pal.slice(0, 3).map((c, i) => <span key={i} style={{ flex: 1, height: 12, borderRadius: 4, background: c }} />)}
                  </div>
                  <div className="t">{t.name}<small>{own ? (save.theme === t.id ? "In use" : "Owned") : "Locked"}</small></div>
                  <button className={`mini ${own ? (save.theme === t.id ? "eq" : "") : save.coins < t.cost ? "off" : "gold"}`} onClick={() => buyTheme(t)}>
                    {own ? (save.theme === t.id ? "✔" : "Use") : `${t.cost} 🪙`}
                  </button>
                </div>
              );
            })}
          </Modal>
        );
      case "settings":
        return (
          <Modal label="Settings" onClose={closeModal}>
            <h2>Settings</h2>
            {([["sound", "🔊 Sounds"], ["haptic", "📳 Vibration"], ["fx", "✨ Extra sparkles"]] as const).map(([k, l]) => (
              <div className="tog" key={k}>
                <span>{l}</span>
                <button className={save.opts[k] ? "on" : ""} aria-label={l} aria-pressed={save.opts[k]} onClick={() => toggleOpt(k)} />
              </div>
            ))}
            <div className="stack">
              <button className="big blue sm" onClick={() => setModal("help")}>How to play</button>
            </div>
          </Modal>
        );
      case "pause":
        return (
          <Modal label="Paused">
            <h2>Paused</h2>
            <div className="stack">
              <button className="big green" onClick={() => { sfx.tap(); onResume?.(); setModal(null); }}>▶ Resume</button>
              <div className="row2">
                <button className="big blue sm" onClick={() => startGame(run?.mode || "classic")}>↻ Restart</button>
                <button className="big gray sm" onClick={() => { sfx.tap(); setModal(null); setScreen("home"); setBombMode(false); }}>🏠 Home</button>
              </div>
              <button className="big gray sm" onClick={() => setModal("settings")}>⚙️ Settings</button>
            </div>
          </Modal>
        );
      case "win":
        return (
          <Modal label="Challenge complete" onClose={closeModal}>
            <div style={{ fontSize: 70, animation: "mjump .5s ease 3" }}>🏆</div>
            <h2>Challenge Complete!</h2>
            <p>You popped {run?.goal} lines. +60 🪙 and a Daily Hero sticker!</p>
            <div className="stack">
              <button className="big green" onClick={closeModal}>Keep playing</button>
              <button className="big gray sm" onClick={() => { setModal(null); setScreen("home"); }}>🏠 Home</button>
            </div>
          </Modal>
        );
      case "over":
        return (
          <Modal label="Game over">
            <h2>{overInfo?.mode === "daily" && !overInfo.goalDone ? "So close!" : "Game Over"}</h2>
            <div className="bigscore">{fmt(overInfo?.score ?? 0)}</div>
            {overInfo?.newBest && <div className="badge">🎉 NEW BEST!</div>}
            <div className="stats">
              <div>BEST<b>{fmt(overInfo?.best ?? 0)}</b></div>
              <div>LINES<b>{overInfo?.lines ?? 0}</b></div>
              <div>COINS<b>+{(overInfo?.bonus ?? 0) + (run?.coins ?? 0)}</b></div>
            </div>
            <div className="stack">
              {run && !run.revived && (
                <button className={`big gold${save.coins >= REVIVE_COST ? " pulse" : ""} sm`} onClick={revive}>💖 Rescue me! ({REVIVE_COST} 🪙)</button>
              )}
              <button className="big green" onClick={() => startGame(overInfo?.mode || "classic")}>▶ Play again</button>
              <div className="row2">
                <button className="big blue sm" onClick={share}>📤 Share</button>
                <button className="big gray sm" onClick={() => { setModal(null); setScreen("home"); }}>🏠 Home</button>
              </div>
            </div>
            <div className="adbox">{adSlot || defaultAd}</div>
          </Modal>
        );
      default:
        return null;
    }
  };

  const showMobileHorizontalAd = isMobileView && isPortrait && typeof window !== "undefined" && window.innerHeight >= 500;
  const showPcVerticalAds = !isMobileView && isFullscreen && showPcSideAds;

  return (
    <div ref={rootRef} className={rootCls} style={themeVars(theme)}>
      <style>{CSS}</style>
      <div className="bgfx" aria-hidden="true">
        {BUBBLES.map((b, i) => (
          <i key={i} style={{ ["--x" as string]: b.x, ["--s" as string]: b.s, ["--t" as string]: b.t, ["--d" as string]: b.d } as React.CSSProperties} />
        ))}
      </div>

      {/* Top Mobile Horizontal Ad (Mobile view only) */}
      {showMobileHorizontalAd && (
        <header className="bp-mobile-ad-bar" aria-label="Advertisement">
          <AdSenseUnit
            key="bloppy-mobile-top-ad"
            slot="8886277242"
            format="auto"
            responsive={true}
            className="bp-mobile-ad"
            label="Advertisement"
          />
        </header>
      )}

      <div className="bp-stage">
        {/* Left vertical ad on PC Fullscreen */}
        {showPcVerticalAds && (
          <aside className="bp-pc-gutter bp-pc-gutter-left" aria-label="Advertisement">
            <AdSenseUnit
              key="bloppy-pc-ad-left"
              slot="6114829581"
              format="auto"
              responsive={true}
              label="Advertisement"
            />
          </aside>
        )}

        {/* Game view or Home view */}
        <div style={{ flex: "1 1 auto", width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative" }}>
          {screen === "home" ? renderHome() : renderGame()}
        </div>

        {/* Right vertical ad on PC Fullscreen */}
        {showPcVerticalAds && (
          <aside className="bp-pc-gutter bp-pc-gutter-right" aria-label="Advertisement">
            <AdSenseUnit
              key="bloppy-pc-ad-right"
              slot="6114829581"
              format="auto"
              responsive={true}
              label="Advertisement"
            />
          </aside>
        )}
      </div>

      {renderModal()}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <i>{t.emoji}</i>
            <span><b>{t.title}</b><small>{t.sub}</small></span>
          </div>
        ))}
      </div>
      <canvas ref={cvRef} className="pf" aria-hidden="true" />
    </div>
  );
}

export default Bloppy;
