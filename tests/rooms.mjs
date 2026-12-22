// Run against wrangler dev with worker/schema.sql applied locally.
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
const base = 'http://localhost:8787'
const post = async (url, body) => {
  const response = await fetch(base + url, {method:'POST', body:JSON.stringify(body)})
  assert.equal(response.status, 200, await response.clone().text())
  return response.json()
}
const room = await post('/api/create-room',{gameId:'typing', countdownSeconds:1, gameSettings:{duration:30,paragraphLength:50}})
assert.match(room.roomCode,/^[A-Z0-9]{5}$/)
assert.equal(room.roomUrl, '/room/' + room.roomCode)
assert.equal(room.roomId, room.roomCode)
const ids = []
const sockets = []
const states = []
async function until(check) {
  for(let i=0;i<100;i++) {
    if(check()) return
    await wait(50)
  }
  throw Error('Timeout ' + JSON.stringify(states))
}
try {
  for (const i of [0,1]) {
    const id = crypto.randomUUID()
    ids.push(id)
    const name = 'Rocket'+i
    assert.equal((await post('/api/player/sync',{id,name})).name,name)
    const socket = new WebSocket('ws://localhost:8787/api/room/'+room.roomCode+'?playerId='+id+'&playerName='+name)
    sockets.push(socket)
    socket.onopen = () => socket.send(JSON.stringify({type:'ROOM_JOIN',playerId:id,playerName:name}))
    socket.onmessage = ({data}) => {
      const msg = JSON.parse(data)
      if(msg.type === 'ROOM_STATE') states[i]=msg.state
      if(msg.type === 'ERROR') throw Error(msg.message)
    }
    await until(()=>states[i]?.players.length === i+1)
    assert.equal(states[i].roomCode, room.roomId)
  }
  sockets[0].send(JSON.stringify({type:'START_NOW'}))
  await until(()=>states.every(s=>s.status==='PLAYING'))
  const race=states[0].gameState
  assert.equal(race.challenge,states[1].gameState.challenge)
  assert.equal(race.challenge.split(' ').length,50)
  assert.equal(race.duration,30)
  await wait(Math.max(0,race.startTime-Date.now())+100)
  sockets.forEach((s,i)=>s.send(JSON.stringify({type:'MATCH_FINISHED',payload:{progress:0.3+i/2,liveMetricValue:20+i}})))
  await until(()=>states.every(s=>s.status==='RESULTS'))
  assert.equal(states[0].players[1].rank,1)
  sockets[0].send(JSON.stringify({type:'REMATCH'}))
  await until(()=>states.every(s=>s.status==='WAITING'))
  await wait(450)
  const winner=await (await fetch(base+'/api/player/'+ids[1])).json()
  assert.equal(winner.wins,1)
  assert.equal(winner.xp,50)
  console.log('D1, room code, two clients, shared passage, results and rematch passed')
} finally {
  sockets.forEach(s=>s.close())
}
