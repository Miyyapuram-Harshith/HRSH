import {useEffect,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {QuestEngine} from '../engine/QuestEngine'
import {GameRegistry} from '../engine/GameRegistry'
import {ScoreEngine} from '../engine/ScoreEngine'
import {ChallengeEngine} from '../engine/ChallengeEngine'
import {usePlayerStore} from '../stores/playerStore'
import {GameCard} from '../components/shared/GameCard'

const features=[
  {id:'typing',title:'Ready, set, type!',copy:'Light up the keyboard, watch your speed climb and race your friends.',button:'Start typing',theme:'violet'},
  {id:'hrsh-karts',title:'Hit the starway!',copy:'Jump lanes, dodge comets and chase a new high score on today’s track.',button:'Go racing',theme:'coral'},
  {id:'puff-patrol',title:'Catch the breeze!',copy:'One tap sends you soaring. Glide through the stars with your own little puff cloud.',button:'Take flight',theme:'lagoon'}
]
export default function Home(){
  const {player,favorites}=usePlayerStore()
  const [feature,select]=useState(0)
  const [recent,setRecent]=useState<string[]>([])
  const [filter,setFilter]=useState('All games')
  const navigate=useNavigate()
  const [quests,setQuests]=useState<Awaited<ReturnType<typeof QuestEngine.getActiveQuests>>>([])
  useEffect(()=>{
    if(player) QuestEngine.getActiveQuests(player.id).then(setQuests).catch(()=>{})
  },[player])
  const [rooms,setRooms]=useState<{id:string,gameId:string,currentPlayers:number,maxPlayers:number}[]>([])
  useEffect(()=>{
    if(player) ScoreEngine.getRecentGames(player.id,4).then(rows=>setRecent(rows.map(r=>r.gameId))).catch(()=>{})
    const abort=new AbortController()
    async function update(){
      try{
        const response=await fetch('/api/live',{signal:abort.signal})
        if(response.ok) setRooms((await response.json()).filter((r:{joinable:boolean})=>r.joinable))
      } catch { /* Offline play remains available */ }
    }
    const refresh = () => { if (!document.hidden) update() }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    const timer=setInterval(refresh,10000)
    return ()=>{
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(timer)
      abort.abort()
    }
  },[player])
  const pick=features[feature]
  const game=GameRegistry.get(pick.id)!
  const daily=GameRegistry.get(ChallengeEngine.getDailyChallenge(ChallengeEngine.getTodayDateString()).gameId)!
  const games=GameRegistry.getAll()
  const list=games.filter(g=>filter==='All games'||(filter==='Friends'&&g.multiplayer)||(filter==='Favorites'&&favorites.includes(g.id))||(filter==='Recent'&&recent.includes(g.id)))
  return <div className="space-y-6 pb-6">
    <div className="flex justify-between items-center gap-3">
      <h1 className="font-black text-xl sm:text-3xl tracking-tight truncate">Hi, {player?.name}! <span aria-hidden="true">👋</span></h1>
      <Link to="/multiplayer" className="whitespace-nowrap text-sm font-bold rounded-full py-2.5 px-4 bg-surface-overlay hover:bg-hrsh-accent">Join a room ↗</Link>
    </div>
    <section className={'arcade-hero '+pick.theme} aria-label="Featured games">
      <div className="relative z-10" key={pick.id}>
        <p className="uppercase font-black text-xs tracking-[.2em]">✦ Arcade spotlight</p>
        <h2>{pick.title}</h2>
        <p className="max-w-sm font-medium text-sm sm:text-base">{pick.copy}</p>
        <div className="flex gap-3 mt-5 items-center flex-wrap">
          <Link className="play-pill" to={'/games/'+game.slug+'?play=1'}>{pick.button} ▶</Link>
          <Link className="font-bold text-sm underline underline-offset-4" to={'/room/create?game='+game.id}>Invite friends</Link>
        </div>
      </div>
      <div className="arcade-orbit" aria-hidden="true">
        <div className="orbit-buddy"><i/></div>
        <em>{feature===0?'A':game.icon}</em><em>{feature===0?'Z':'⚡'}</em><em>★</em>
      </div>
    </section>
    <div className="grid grid-cols-3 gap-2 sm:gap-4">
      {features.map((f,i)=><button className="spot-choice" key={f.id} aria-pressed={feature===i} onClick={()=>select(i)}>
        <span>{GameRegistry.get(f.id)?.icon}</span>{GameRegistry.get(f.id)?.title}
      </button>)}
    </div>
    <div className="flex justify-between items-center flex-wrap gap-3">
      <Link to={'/games/'+daily.slug} className="font-bold text-sm text-amber-200 hover:underline">☀ Today’s pick · {daily.title} →</Link>
      <button className="text-sm text-cyan-200 font-bold" onClick={()=>navigate('/games/'+games[Math.floor(Math.random()*games.length)].slug)}>Shuffle games ↝</button>
    </div>
    {!!quests.length&&<details className="bg-surface-raised rounded-2xl px-4 py-3">
      <summary className="font-bold text-sm cursor-pointer">Daily quests · {quests.filter(q=>q.completed).length}/{quests.length} complete</summary>
      {quests.map(q=><p className="text-sm mt-2" key={q.questId}>{q.completed?'✓':'○'} {QuestEngine.describe(q.questId)} · {q.progress}</p>)}
    </details>}
    {rooms.length>0&&<div className="flex flex-wrap gap-3 items-center"><h2 className="font-bold">Open rooms</h2>{rooms.slice(0,4).map(r=><Link key={r.id} className="rounded-full bg-surface-raised p-3" to={'/room/'+r.id}>{GameRegistry.get(r.gameId)?.title} · {r.currentPlayers}/{r.maxPlayers}</Link>)}</div>}
    <section>
      <div className="flex flex-wrap gap-2 mb-4">
        {['All games','Friends','Favorites','Recent'].map(tag=><button key={tag} aria-pressed={filter===tag} onClick={()=>setFilter(tag)} className={'rounded-full text-sm font-bold py-2 px-3 '+(tag===filter?'bg-lime-300 text-indigo-950':'bg-surface-raised text-text-secondary')}>{tag}</button>)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
        {list.map(g=><GameCard key={g.id} game={g}/>)}
      </div>
      {!list.length&&<p className="text-text-secondary py-6">{filter==='Favorites'?'Tap a heart on a game page to save it here.':'Finish a solo game to see it here.'}</p>}
    </section>
  </div>
}
