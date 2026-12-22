import { games } from './games.ts'

export const origin = 'https://hrsh.live'
const pages:Record<string,[string,string]>={
  '/':['HRSH Arcade — Free Browser Games and Typing Races','Practice typing, race karts, solve puzzles and play with friends in private rooms. Play free on mobile or desktop.'],
  '/games':['All Games | HRSH Arcade','Browse free arcade games, puzzles, typing practice and multiplayer challenges by category.'],
  '/multiplayer':['Play With Friends | HRSH Arcade','Create a room or join with a five-character code to race friends, play chess or guess words.'],
  '/challenges':['Daily Challenges | HRSH Arcade','Find today’s featured game and practice a new arcade challenge.'],
  '/about':['About HRSH Arcade','Learn about the free games on HRSH Arcade.'],
  '/privacy':['Privacy | HRSH Arcade','See where your nickname, game history and multiplayer results are stored.'],
  '/accessibility':['Accessibility | HRSH Arcade','Information about accessible play on HRSH Arcade.'],
}
export const publicPaths=[...Object.keys(pages), ...games.map(game=>'/games/'+game.slug)]
export function metadata(path:string) {
  const game=games.find(g=>path==='/games/'+g.slug)
  const url=origin+path
  const [title,description]=game ? [game.title+' — Play Free Online | HRSH Arcade',game.description] :
    pages[path] ?? ['HRSH Arcade',pages['/'][1]]
  const schema=game ? {
    '@context':'https://schema.org','@type':'VideoGame',name:game.title,url,description,
    genre:game.tags, isAccessibleForFree:true, gamePlatform:'Web browser',
    playMode:game.multiplayer ? (game.minPlayers===1?['SinglePlayer','MultiPlayer']:'MultiPlayer'):'SinglePlayer',
  } : {
    '@context':'https://schema.org','@type':path==='/'?'WebSite':'WebPage',name:title,url,description
  }
  return {title,description,url,schema,robots:game||pages[path]?'index, follow':'noindex, nofollow'}
}
