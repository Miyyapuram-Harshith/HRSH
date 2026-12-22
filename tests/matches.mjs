import assert from 'node:assert/strict'
import {MatchEngine as engine} from '../worker/src/MatchEngine.ts'
const players=[{id:'red'},{id:'blue'}]
for(const game of ['hrsh-karts','puff-patrol']) {
  const race=engine.initialize(game,{},players)
  assert.deepEqual(race.players,['red','blue'])
  assert.equal(race.duration,45)
  assert.ok(Number.isInteger(race.seed))
}
for(const [game,moves] of [['tic-tac-toe',[0,3,1,4,2]],['connect-four',[0,1,0,1,0,1,0]]]) {
  const state=engine.initialize(game,{},players)
  moves.forEach((n,i)=>{
    const action=game==='tic-tac-toe'?{type:'PLACE',index:n}:{type:'DROP',col:n}
    const result=engine.processAction(game,action,players[i%2].id,state)
    assert.equal(result.matchEnded,i===moves.length-1)
  })
  assert.equal(state.winner,'red')
}
const game='word-guesser'
const word=engine.initialize(game,{},players)
engine.processAction(game,{type:'PICK_WORD',word:'cloud'},'red',word)
assert.equal(engine.getMaskedState(game,word,'blue').word,'•••••')
assert.ok(engine.processAction(game,{type:'GUESS',word:'cloud'},'blue',word).matchEnded)
const chess=engine.initialize('chess',{},players)
assert.ok(engine.processAction('chess',{type:'MOVE',move:'e4'},'red',chess).updated)
assert.ok(engine.processAction('chess',{type:'RESIGN'},'red',chess).matchEnded)
assert.equal(chess.winner,'blue')
console.log('Sprint setup, duel wins, word guessing and chess passed')
