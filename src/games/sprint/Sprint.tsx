import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { GameComponentProps } from '../../types/game'
import { useRoomStore } from '../../stores/roomStore'

type Token = { id: number, x: number, y: number, type: 'star'|'zap'|'rock' }
const clamp = (value:number, min:number, max:number) => Math.min(max, Math.max(min, value))

function course(seed:number, flying:boolean) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  return Array.from({length:88}, (_,id):Token => ({
    id, x: flying ? 0 : 100 + 100*Math.floor(random()*3),
    y: flying ? 100+random()*300 : 0,
    type: id%7===5 ? 'zap' : random()<0.42 ? 'rock' : 'star'
  }))
}

export default function Karts(props: GameComponentProps) {
  return <Sprint {...props} flying={false}/>
}
export function Puff(props: GameComponentProps) {
  return <Sprint {...props} flying/>
}

function Sprint({flying, multiplayerState: race, isPaused, onGameStart, onGameEnd,
  onMatchProgress, onMatchFinished, onScoreUpdate, multiplayerRole}: GameComponentProps & {flying:boolean}) {
  const players = useRoomStore(s=>s.players)
  const spectator = multiplayerRole === 'spectator'
  const [running, setRunning] = useState(!!race)
  const [seed] = useState(()=>race?.seed ?? Math.floor(Date.now()/86400000))
  const [items] = useState(()=>course(seed,flying))
  const duration = race?.duration ?? 45
  const startAt = race?.startTime
  const [delay,setDelay] = useState(race ? 2 : 0)
  const [frame,setFrame] = useState({x:flying?80:200,y:flying?250:410,score:0,combo:0,elapsed:0,
    shield:0, flash:0, travel:0, tokens:[] as Token[]})
  const sim = useRef({...frame, lane:1, velocity:0, next:0, moves:0, done:false, sent:-1})
  const report = useEffectEvent((score:number, finished:boolean, moves:number)=>{
    if (race) {
      const send = finished ? onMatchFinished : onMatchProgress
      send?.(score/10000,score)
    } else if (finished) {
      onGameEnd({gameId:flying?'puff-patrol':'hrsh-karts',mode:'sprint',score,won:score>=500,
        duration:duration*1000, moves,personalBest:false,data:{seed},timestamp:Date.now()})
    } else onScoreUpdate(score)
  })
  function steer(direction:number) {
    if (!running || delay || isPaused || sim.current.done) return
    const s = sim.current
    s.moves++
    if (flying) s.velocity = -248
    else s.lane = clamp(s.lane+direction,0,2)
  }
  const keyPress = useEffectEvent((event:KeyboardEvent)=>{
    const keys = flying ? ['Space','ArrowUp'] : ['ArrowLeft','ArrowRight']
    if (!keys.includes(event.code) || !running) return
    event.preventDefault()
    if (!event.repeat) steer(event.code==='ArrowLeft'?-1:1)
  })
  useEffect(()=>{
    if (!running || isPaused) return
    let last=performance.now(), request=0
    const s=sim.current
    function advance(now:number) {
      const dt=clamp((now-last)/1000,0,0.05)
      last=now
      const seconds=startAt ? (Date.now()-startAt)/1000 : s.elapsed+dt
      setDelay(Math.max(0,Math.ceil(-seconds)))
      if (seconds>=0 && !s.done) {
        s.elapsed=seconds
        s.shield=Math.max(0,s.shield-dt)
        s.flash=Math.max(0,s.flash-dt)
        const distance=dt*(195+seconds*3.4)
        s.travel+=distance
        if(flying) {
          s.velocity+=580*dt
          s.y=clamp(s.y+s.velocity*dt,38,462)
          if(s.y===462 || s.y===38) s.velocity=0
        } else s.x+=(100+s.lane*100-s.x)*Math.min(1,dt*16)
        if(s.next<items.length && s.travel>s.next*160) {
          const item=items[s.next++]
          s.tokens.push({...item,...(flying?{x:430}:{y:-25})})
        }
        s.tokens=s.tokens.filter(t=>{
          if(flying) t.x-=distance
          else t.y+=distance
          if(Math.hypot(t.x-s.x,t.y-s.y)<36) {
            if(t.type==='rock' && !s.shield) {
              s.combo=0
              s.score=Math.max(0,s.score-25)
              s.flash=0.35
            } else {
              if(t.type==='zap') s.shield=3
              s.combo++
              s.score+=10*Math.min(5,s.combo)*(s.shield?2:1)
            }
            return false
          }
          return t.x > -30 && t.y < 530
        })
        s.done=seconds>=duration
        if(s.elapsed-s.sent>=0.3 || s.done) {
          report(s.score,s.done,s.moves)
          s.sent=s.elapsed
        }
        setFrame({...s,tokens:s.tokens.map(t=>({...t}))})
      }
      if(!s.done) request=requestAnimationFrame(advance)
    }
    const listen=(event:KeyboardEvent)=>keyPress(event)
    window.addEventListener('keydown',listen)
    request=requestAnimationFrame(advance)
    return ()=>{ cancelAnimationFrame(request); window.removeEventListener('keydown',listen) }
  },[duration,startAt,flying,items,isPaused,running])

  const offset=frame.travel%80
  const remaining=Math.max(0,Math.ceil(duration-frame.elapsed))
  return <div className="mx-auto max-w-md px-2 py-3 select-none">
    <div className="flex justify-between font-black mb-2 tabular-nums">
      <span className="text-yellow-300">★ {frame.score}</span>
      <span>{frame.shield ? '⚡ Double points' : 'Combo ×'+Math.min(5,frame.combo)}</span>
      <span>{remaining}s</span>
    </div>
    <div className="relative overflow-hidden rounded-3xl bg-indigo-950">
      <svg viewBox="0 0 400 500" className="w-full max-h-[55dvh] touch-none" aria-label={flying?'Sky course':'Three lane raceway'}
        onPointerDown={event=>{ const box=event.currentTarget.getBoundingClientRect(); steer(event.clientX<box.left+box.width/2?-1:1) }}>
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor={flying?'#6442dc':'#311364'}/><stop offset="1" stopColor={flying?'#ff9982':'#126888'}/>
          </linearGradient>
          <pattern id="edge" width="24" height="80" patternUnits="userSpaceOnUse" y={offset}>
            <rect width="24" height="40" fill="#fc4d89"/><rect y="40" width="24" height="40" fill="#fafaff"/>
          </pattern>
        </defs>
        <rect width="400" height="500" fill="url(#sky)"/>
        {flying ? <>
          <circle cx="315" cy="105" r="58" fill="#ffe493"/>
          {[0,1,2,3,4].map(i=><g key={i} fill="#ffffff44" transform={`translate(${430-((frame.travel/5+i*197)%550)} ${65+i*97})`}>
            <rect width="100" height="30" rx="15"/><circle cx="45" r="27"/>
          </g>)}
          <path fill="#6728ac" d="M0 490Q100 418 200 475T400 458V500H0Z"/>
        </> : <>
          <rect x="38" width="324" height="500" fill="url(#edge)"/>
          <rect x="50" width="300" height="500" fill="#212249"/>
          <path d="M150 0V500 M250 0V500" stroke="#b3cdf8" strokeWidth="4" strokeDasharray="42 38" strokeDashoffset={-offset}/>
          <path d="M22 0V500 M378 0V500" stroke="#50eaff" strokeWidth="6" strokeDasharray="65 15" strokeDashoffset={-offset}/>
        </>}
        {frame.tokens.map(t=><text key={t.id} textAnchor="middle" fontSize="34" x={t.x} y={t.y+11}>{t.type==='rock'?'☄️':t.type==='star'?'⭐':'⚡'}</text>)}
        <g transform={`translate(${frame.x} ${frame.y})`}>
          {!!frame.shield && <circle r="34" fill="#00eeff44" stroke="#74ffff" strokeWidth="3"/>}
          {flying ? <>
            <circle cx="-32" cy="12" r="10" fill="#d8ff86"/><circle cx="-51" cy="19" r="6" fill="#d8ff8699"/>
            <ellipse rx="25" ry="22" fill="#bbfa59" stroke="#213554" strokeWidth="3"/>
            <path d="M-6 -2v-6 M10 -2v-6 M-4 6q8 8 15 -1" fill="none" stroke="#182039" strokeWidth="4" strokeLinecap="round"/>
          </> : <>
            <path d="M-13 23L-7 48 0 22 8 50 14 23" fill="#45faff"/>
            <rect x="-24" y="-22" width="48" height="44" rx="9" fill="#08091d"/>
            <rect x="-18" y="-31" width="36" height="60" rx="12" fill="#ff536d"/>
            <rect x="-14" y="-17" width="28" height="16" rx="6" fill="#93f4ff"/>
            <path d="M0 3V25 M-19 21H19" stroke="#ffea77" strokeWidth="6"/>
          </>}
        </g>
        {!!frame.flash && <rect width="400" height="500" fill="#f4375366"/>}
      </svg>
      {(!running || delay>0 || !remaining || spectator) && <div className="absolute inset-0 grid place-content-center text-center bg-indigo-950/80 p-6">
        <h2 className="text-3xl font-black mb-4">{spectator?'Spectating':delay || (!remaining?'Finish!':flying?'Puff Patrol':'HRSH Karts')}</h2>
        {!running && <>
          <p className="mb-5">Collect stars, dodge comets and grab lightning for a shield and double points. Aim for 500!</p>
          <button className="rounded-full px-6 py-4 bg-lime-300 text-indigo-950 font-black" onClick={()=>{setRunning(true);onGameStart()}}>Start daily course →</button>
        </>}
      </div>}
    </div>
    <div className="flex mt-3 gap-3">
      {(flying?[1]:[-1,1]).map(d=><button key={d} onClick={()=>steer(d)} className="flex-1 touch-manipulation bg-hrsh-accent py-3 rounded-xl font-black active:scale-95">
        {flying?'💨 Puff up · Space':d<0?'← Left':'Right →'}
      </button>)}
    </div>
    {race && <ol className="mt-3 flex flex-wrap gap-2">{players.filter(p=>!p.isSpectator).sort((a,b)=>(b.liveMetricValue??0)-(a.liveMetricValue??0)).map(p=><li className="px-3 py-2 bg-surface-overlay rounded-lg" key={p.id}>{p.name} · {p.liveMetricValue} pts</li>)}</ol>}
  </div>
}
