import {racerPositions} from './positions'
import {RaceKey} from './RaceCursors'
import {useMemo, useCallback, useEffect, useEffectEvent, useRef, useState} from 'react'
import {ScoreEngine} from '../../engine/ScoreEngine'
import {Link} from 'react-router-dom'
import type {GameComponentProps} from '../../types/game'
import {useRoomStore} from '../../stores/roomStore'
import {usePlayerStore} from '../../stores/playerStore'
import {TypingLeaderboard} from '../../components/game/TypingLeaderboard'
import {PaceGraph, TypingArea} from './TypingArea'
import {newRun, packs, passage, stats, strike, type Pack} from './practice'
import './typing.css'

type Setup={pack:Pack, mode:'time'|'words', amount:number, numbers:boolean, punctuation:boolean}
const initial:Setup={pack:'Everyday',mode:'time',amount:30,numbers:false,punctuation:false}
function readReview():string[] {
  try { return JSON.parse(sessionStorage.getItem('typing.review')||'[]') } catch { return [] }
}
function makeText(s:Setup,review:string[]) {
  return passage(s.pack,review,s.mode==='words'?s.amount:600,s.punctuation,s.numbers)
}

export default function TypingGame({multiplayerState:race, multiplayerRole,isPaused,onGameStart,onGameEnd,onMatchProgress,onMatchFinished,onScoreUpdate}:GameComponentProps) {
  const players=useRoomStore(s=>s.players)
  const player=usePlayerStore(s=>s.player)
  const options=usePlayerStore(s=>s.settings?.customizations?.typing)
  const [review]=useState(readReview)
  const [setup,setSetup]=useState<Setup>(()=>{
    try {
      if(review.length && sessionStorage.getItem('typing.drill')==='yes') return {...initial,pack:'Review',mode:'words',amount:10}
      const saved=JSON.parse(sessionStorage.getItem('typing.setup')||'null')
      if(saved && Object.hasOwn(packs,saved.pack) &&
        (saved.mode==='words'?[10,25,50,100]:[15,30,60,120]).includes(saved.amount)) return saved
    } catch { /* Storage is optional */ }
    return initial
  })
  const [solo,setSolo]=useState(()=>makeText(setup,review))
  const [quiet,setQuiet]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mode=setup.amount+(setup.mode==='time'?'s':'w')
  const [record,setRecord]=useState<{mode:string,score:number}|null>(null)
  const [goal,setGoal]=useState(30)
  const best=record?.mode===mode?record.score:0
  useEffect(()=>{
    let active=true
    if(player && !race) ScoreEngine.getPersonalBest(player.id,'typing',mode)
      .then(pb=>{if(active) setRecord({mode,score:pb?.score??0})}).catch(()=>{})
    return ()=>{active=false}
  },[mode,player,race])
  // On rejoin the server still knows the last accepted position.
  const self = race ? players.find(p=>p.id===player?.id) : undefined
  const [run,setRun]=useState(()=> {
    const cursor = Math.round((self?.progress ?? 0) * (race?.challenge?.length ?? 0))
    return {...newRun(),cursor,hits:cursor}
  })
  const [elapsed,setElapsed]=useState(()=>self?.finished ? Math.min(race.duration*1000,Date.now()-race.startTime) : 0)
  const [samples,setSamples]=useState<number[]>([])
  const [done,setDone]=useState(!!self?.finished)
  const clock=useRef({base:0,pausedAt:0,finished:false,lastReport:0,lastCursor:0,lastWpm:0})
  const [started,setStarted]=useState(!!race)
  const [count,setCount]=useState(race&&!self?.finished?2:0)
  const text:string=race?.challenge??solo
  const deadline=race?race.duration*1000:setup.mode==='time'?setup.amount*1000:Infinity
  const spectator=multiplayerRole==='spectator'
  const racers=useMemo(()=>race ? racerPositions(players,player?.id,text.length) : undefined,
    [race,players,player?.id,text.length])
  const leader=racers?.reduce((pos,p)=>p.offline||p.finished?pos:Math.max(pos,p.position),0)??0
  const [following,setFollowing]=useState('')
  const watched=racers?.find(p=>p.id===following&&!p.offline&&!p.finished)
  const {wpm:localWpm,accuracy}=stats(run,elapsed)
  const wpm=self?.finished ? self.liveMetricValue ?? localWpm : localWpm
  const remaining=Math.ceil((deadline-elapsed)/1000)
  const fraction=run.cursor/text.length
  const progress=race||setup.mode==='words'?fraction:elapsed/deadline
  const pace=goal||best||30
  const ghost=Math.min(text.length, Math.floor(pace*elapsed/12000))
  const delta=run.cursor-ghost
  const startAt=race?.startTime
  const accents:Record<string,string>={matrix:'#81ffb0',slate:'#bfd3f9',amber:'#ffd66b'}
  const accent=accents[String(options?.theme)] || (options?.primaryColor && options.primaryColor!=='#8b5cf6'?String(options.primaryColor):'#64f5e3')
  useEffect(()=>{try{sessionStorage.removeItem('typing.drill')}catch{ /* optional */ }},[])
  function change(patch:Partial<Setup>) {
    const next={...setup,...patch}
    if(next.pack!=='Review'){
      try {sessionStorage.setItem('typing.setup',JSON.stringify(next))} catch { /* optional */ }
    }
    setSetup(next)
    setSolo(makeText(next,review))
  }
  const finish=useCallback((final:typeof run,ms:number)=>{
    if(clock.current.finished || spectator) return
    clock.current.finished=true
    setDone(true)
    setElapsed(ms)
    const score=stats(final,ms)
    if(race) return onMatchFinished?.(final.cursor/text.length,score.wpm)
    try {sessionStorage.setItem('typing.review',JSON.stringify(final.review))} catch { /* optional */ }
    onGameEnd({gameId:'typing',mode,score:score.wpm,
      won:score.accuracy>=95 && final.cursor>0,duration:ms,moves:final.hits+final.misses,personalBest:false,
      data:{...score,errors:final.errors,pace,best:final.best,misses:final.misses,review:final.review,samples:[...samples,score.wpm]},timestamp:Date.now()})
  },[spectator,race,onMatchFinished,text.length,onGameEnd,mode,pace,samples])
  const interval=race?60:100
  const tick=useEffectEvent(()=>{
    const now=Date.now()
    const c=clock.current
    const ms=now-(startAt??c.base)
    setCount(Math.max(0,Math.ceil(-ms/1000)))
    if(ms<0||c.finished)return
    if(ms>=deadline) return finish(run,deadline)
    // Keep the cursor channel fast without repainting the dashboard on every idle tick.
    if(!race || run.cursor!==c.lastCursor || Math.floor(ms/1000)!==Math.floor(elapsed/1000)) setElapsed(ms)
    const speed=stats(run,ms).wpm
    if(ms>=(samples.length+1)*1000) setSamples(old=>[...old,speed])
    const moved=run.cursor!==c.lastCursor
    if(race ? moved || (now-c.lastReport>=1000 && speed!==c.lastWpm) : now-c.lastReport>=250) {
      c.lastCursor=run.cursor
      c.lastWpm=speed
      c.lastReport=now
      if(race)onMatchProgress?.(fraction,speed)
      else onScoreUpdate(speed)
    }
  })
  useEffect(()=>{
    if(!started||done||spectator)return
    const c=clock.current
    if(isPaused){ c.pausedAt=Date.now(); return }
    if(c.pausedAt){ c.base+=Date.now()-c.pausedAt; c.pausedAt=0 }
    const timer=setInterval(tick,interval)
    return ()=>clearInterval(timer)
  },[started,isPaused,done,spectator,interval])
  const press=useCallback((key:string)=>{
    if(count||done||isPaused||spectator||(!started&&key==='Backspace'))return
    if(!started){
      clock.current.base=Date.now()
      setStarted(true)
      onGameStart()
    }
    const ms=Date.now()-(startAt??clock.current.base)
    if(ms>=deadline)return finish(run,deadline)
    const next=strike(run,text,key)
    setRun(next)
    if(next.cursor===text.length) finish(next,ms)
  },[count,done,isPaused,spectator,started,onGameStart,startAt,deadline,finish,run,text])
  return <section className={'typing-lab '+(quiet?'quiet':'')} style={{'--spark':accent} as React.CSSProperties}>
    <header className="flex items-center justify-between gap-2 flex-wrap">
      <h2 className="font-black text-xl tracking-tight"><span>✦</span> {race?'Live race':'Type Orbit'}</h2>
      <div className="flex items-center gap-2">
        {!spectator && <button aria-pressed={quiet} onClick={()=>{setQuiet(!quiet);document.querySelector<HTMLInputElement>('.type-window input')?.focus({preventScroll:true})}}>{quiet?'Show dashboard':'Quiet mode'}</button>}
        {!race&&!started&&<Link to="/room/create?game=typing">Race friends ↗</Link>}
      </div>
    </header>
    {!race&&!started&&<div className="type-options">
      <select aria-label="Word pack" value={setup.pack} onChange={e=>change({pack:e.target.value as Pack})}>
        {Object.keys(packs).map(key=><option key={key}>{key}</option>)}
        {!!review.length&&<option value="Review">Missed words</option>}
      </select>
      <button aria-pressed={setup.mode==='time'} onClick={()=>change({mode:'time',amount:30})}>Time</button>
      <button aria-pressed={setup.mode==='words'} onClick={()=>change({mode:'words',amount:25})}>Words</button>
      {(setup.mode==='time'?[15,30,60,120]:[10,25,50,100]).map(n=><button key={n} aria-pressed={setup.amount===n} onClick={()=>change({amount:n})}>{n}{setup.mode==='time'?'s':''}</button>)}
      {setup.pack!=='Review'&&<>
        <button aria-pressed={setup.punctuation} onClick={()=>change({punctuation:!setup.punctuation})}>! ?</button>
        <button aria-pressed={setup.numbers} onClick={()=>change({numbers:!setup.numbers})}>123</button>
      </>}
      <select aria-label="Pace target" value={goal} onChange={e=>{
        setGoal(Number(e.target.value))
        if(matchMedia('(pointer:fine)').matches) document.querySelector<HTMLInputElement>('.type-window input')?.focus({preventScroll:true})
      }}>
        {[15,30,45,60,90,120].map(speed=><option key={speed} value={speed}>Pace · {speed} WPM</option>)}
        {!!best && <option value={0}>My best · {best} WPM</option>}
      </select>
      <button onClick={()=>change({})}>Shuffle ↻</button>
    </div>}
    {!spectator&&<>
      <div className="type-metrics">
        <div><strong>{Number.isFinite(deadline)?remaining+'s':text.slice(run.cursor).split(' ').length}</strong>{Number.isFinite(deadline)?'left':'words left'}</div>
        {!quiet&&<>
          <div><strong>{wpm}</strong>WPM</div>
          <div><strong>{accuracy}%</strong>accuracy</div>
          <div><strong>{run.combo}</strong>clean keys</div>
          <div className="hidden md:block"><PaceGraph samples={samples}/>Speed over time</div>
        </>}
      </div>
      <div className="flight"><div style={{width:progress*100+'%'}}>{!quiet&&<b>🚀</b>}</div></div>
      {!race&&!quiet&&<div className="flex items-center justify-between gap-2 mb-3 text-xs font-bold text-slate-300">
        <span>👻 {pace} WPM · {started ? Math.abs(delta)+' keys '+(delta>=0?'ahead':'behind') : 'Pace guide'}</span>
        <span>{best?'Best · '+best+' WPM':'First run in this mode'}</span>
      </div>}
      {racers && <RaceKey racers={racers} cursor={run.cursor}/>}
      {count>0?<div className="text-center text-6xl font-black p-12">{count}</div>:done?<p className="p-6 text-center">Finished · {wpm} WPM · {accuracy}% accuracy</p>:
        <TypingArea racers={racers} ghost={!quiet && !race && started ? ghost : -1} errors={run.errors} text={text} cursor={run.cursor} wrong={run.wrong} locked={isPaused} quiet={quiet} press={press}/>}
      {!quiet&&!done&&<p className="text-center text-xs text-slate-300 mt-4">{run.combo>=25?'Smooth flying! Keep a steady rhythm.':'Retry a missed letter to move on. Each mistake counts toward accuracy.'}</p>}
    </>}
    {spectator && racers && <>
      <label className="my-3 flex items-center gap-2 text-sm">Follow
        <select aria-label="Follow racer" value={watched?.id??''} onChange={e=>setFollowing(e.target.value)}>
          <option value="">Leader</option>
          {racers.filter(p=>!p.offline&&!p.finished).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <RaceKey racers={racers} cursor={null}/>
      <TypingArea watching racers={racers} ghost={-1} errors={run.errors} text={text} cursor={watched?.position??leader}
        wrong={false} locked quiet press={press}/>
    </>}
    {race&&<TypingLeaderboard players={players} myPlayerId={player?.id} maxDisplay={15}/>}
  </section>
}
