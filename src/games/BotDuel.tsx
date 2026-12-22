import {useRef, useState, type ComponentType} from 'react'
import {MatchEngine} from '../../worker/src/MatchEngine'
import type {GameComponentProps} from '../types/game'

type Duel = 'tic-tac-toe'|'connect-four'
function chooseMove(game:Duel, state:any) {
  const moves=game==='tic-tac-toe'
    ? [4,0,2,6,8,1,3,5,7].map(index=>({type:'PLACE',index}))
    : [3,2,4,1,5,0,6].map(col=>({type:'DROP',col}))
  // Take a win, block a win, then favor the middle.
  let fallback
  for (const turn of ['bot','you']) {
    for(const action of moves) {
      const copy=structuredClone(state)
      copy.turn=turn
      if(!MatchEngine.processAction(game,action,turn,copy).updated) continue
      fallback??=action
      if(copy.winner===turn) return action
    }
  }
  return fallback
}

export function BotDuel({game, Board, ...props}:GameComponentProps & {game:Duel, Board:ComponentType<GameComponentProps>}) {
  const [state,setState]=useState(()=>MatchEngine.initialize(game,{},[{id:'you'},{id:'bot'}]))
  const started=useRef(0)
  const moves=useRef(0)
  function play(action:unknown) {
    if(props.isPaused || !state || state.winner || state.isDraw) return
    const next=structuredClone(state)
    const move=MatchEngine.processAction(game,action,'you',next)
    if(!move.updated)return
    if(!started.current){started.current=Date.now();props.onGameStart()}
    moves.current++
    if(!move.matchEnded) {
      const reply=chooseMove(game,next)
      if(reply)MatchEngine.processAction(game,reply,'bot',next)
    }
    setState(next)
    if(next.winner || next.isDraw){
      const won=next.winner==='you'
      props.onGameEnd({gameId:game,mode:'vs-ai',score:won?100:next.isDraw?50:0,won,
        duration:Date.now()-started.current,moves:moves.current,personalBest:false,
        timestamp:Date.now(),data:{draw:next.isDraw}})
    }
  }
  return <Board {...props} multiplayerState={state} multiplayerRole="player1" onMultiplayerAction={play}/>
}
