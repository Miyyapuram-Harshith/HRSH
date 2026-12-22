export const packs = {
  Everyday: 'run day with read through just bring when new before like even never music quiet from into happy every open think small world play believe true how time story between learn kind garden page purple blue start light help jump write color little play river paint build way move over best bright about under high next each find always friend together change water smile',
  Space: 'orbit moon rocket meteor cosmic comet solar star planet gravity launch eclipse galaxy pilot asteroid mission satellite nebula crater dust light spark cluster eclipse sky blast engine astronaut shuttle mars lander horizon rover oxygen telescope signal',
  Nature: 'forest river bamboo valley whale otter cloud leaf rainbow turtle fern panda dolphin acorn blossom mango waterfall koala jungle pebble butterfly wild coral ocean meadow lizard feather canyon meadow breeze sunlight',
  'Home row': 'sad lad dad fall flask salad add ask lass hall glass dash shall half flag glad ash lash flash all had fad has alas',
  Code: 'return const let function value string while async await true false import export index public class array number type object null break default console render switch debug throw promise fetch loop variable length style key',
}
export type Pack = keyof typeof packs | 'Review'
export function passage(pack:Pack, review:string[], count:number, symbols:boolean, numbers:boolean) {
  const words = pack === 'Review' && review.length ? review : packs[pack === 'Review' ? 'Everyday' : pack].split(' ')
  return Array.from({length:count},(_,i)=>{
    let word = words[Math.floor(Math.random()*words.length)]
    if(pack==='Review') return word
    if(numbers && i%5===3) word=String(Math.floor(Math.random()*1000))
    if(symbols && i%4===3) word+=['.',',','!','?'][Math.floor(Math.random()*4)]
    return word
  }).join(' ')
}
export function newRun() {
  return {cursor:0, hits:0, misses:0, combo:0, best:0, wrong:false, errors:{} as Record<string,number>, review:[] as string[]}
}
export function strike(run:ReturnType<typeof newRun>, text:string, key:string) {
  if(key==='Backspace') return {...run,cursor:Math.max(0,run.cursor-Number(!run.wrong)),wrong:false,combo:0}
  if(key!==text[run.cursor]) {
    const i = text[run.cursor]===' ' ? run.cursor-1 : run.cursor
    const word = text.slice(0,i+1).split(' ').pop()! + text.slice(i+1).split(' ')[0]
    const target=text[run.cursor].toLowerCase()
    const errors={...run.errors,[target]:(run.errors[target]??0)+1}
    return {...run,errors,wrong:true,combo:0,misses:run.misses+1,review:[...new Set([word,...run.review])].slice(0,20)}
  }
  return {...run, cursor:run.cursor+1,hits:run.hits+1,combo:run.combo+1,best:Math.max(run.best,run.combo+1),wrong:false}
}
export function stats(run:ReturnType<typeof newRun>, ms:number) {
  const keys=run.hits+run.misses
  return {accuracy:keys?Math.round(run.hits*100/keys):100, wpm:Math.round(run.cursor*12000/Math.max(1000,ms))}
}
