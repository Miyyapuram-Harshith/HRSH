import { lazy } from 'react'
import { games } from '../data/games'

// Create stable component identities once. Bundles load on first render.
export const gameComponents = Object.fromEntries(
  games.map(game=>[game.id,lazy(game.component)] as const)
)
