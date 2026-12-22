import type { PlayerInfo } from '../../stores/roomStore'

const colors = ['#ffbd61','#ff88c5','#9abaFF','#bbf780','#d8a6ff','#ff947e','#72e3ff','#fff28c']

export function racerPositions(players: PlayerInfo[], self: string | undefined, length: number) {
  return players.filter(p => !p.isSpectator).map((p, index) => ({
    id: p.id,
    name: p.name,
    number: index + 1,
    color: colors[index % colors.length],
    position: Math.round(Math.min(1, Math.max(0, p.progress ?? 0)) * length),
    finished: p.finished,
    offline: p.connectionState !== 'CONNECTED'
  })).filter(p => p.id !== self)
}

