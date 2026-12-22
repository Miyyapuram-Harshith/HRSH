import type { racerPositions } from './positions'
import { RaceCursors } from './RaceCursors'
import { memo, useMemo, useLayoutEffect, useRef, useState } from 'react'
import { usePlayerStore } from '../../stores/playerStore'

type Props = {racers?:ReturnType<typeof racerPositions>,watching?:boolean,ghost:number,errors:Record<string,number>,text:string,cursor:number,wrong:boolean,locked:boolean,quiet:boolean,press:(key:string)=>void}

export const TypingArea = memo(function TypingArea({racers,watching,ghost,errors,text,cursor,wrong,locked,quiet,press}:Props) {
  const input=useRef<HTMLInputElement>(null)
  const active=useRef<HTMLSpanElement>(null)
  const viewport=useRef<HTMLDivElement>(null)
  const [focused,setFocused]=useState(false)
  const options=usePlayerStore(s=>s.settings?.customizations?.typing)
  const font=options?.fontStyle
  const next=text[cursor]
  const start=Math.max(0,text.lastIndexOf(' ',Math.max(0,cursor-95))+1)
  const visible=text.slice(start,cursor+220)
  useLayoutEffect(()=>{
    if(!locked && matchMedia('(pointer:fine)').matches) input.current?.focus({preventScroll:true})
  },[locked,text])
  useLayoutEffect(()=>{
    const box=viewport.current
    if(!box)return
    const follow=()=>{
      const caret=active.current
      if(caret) box.scrollTop=Math.max(0,caret.offsetTop-box.clientHeight/3)
    }
    const resize=new ResizeObserver(follow)
    resize.observe(box)
    return ()=>resize.disconnect()
  },[text])
  useLayoutEffect(()=>{
    const box=viewport.current, caret=active.current
    if(box && caret) box.scrollTop=Math.max(0,caret.offsetTop-box.clientHeight/3)
  },[cursor,text])
  const caretStyle=options?.caretStyle??'line'
  const letters=useMemo(()=>visible.split('').map((char,i)=>{
    const n=start+i
    return <span key={n} ref={n===cursor?active:null}
      className={(n<cursor?'ink':n===cursor&&!watching?'current '+caretStyle:'')+(n===ghost?' pace-caret':'')}>
      {char===' ' && n===cursor && !watching?'·':char}
    </span>
  }),[visible,start,cursor,ghost,caretStyle,watching])
  function tapKey(key:string) {
    if(matchMedia('(pointer:fine)').matches) input.current?.focus({preventScroll:true})
    press(key)
  }
  const label=next===' '?'Space':next
  return <>
    <div className={'type-window '+(wrong?'miss ':'')+(font==='serif'?'font-serif':font==='sans'?'font-sans':'font-mono')}>
      <div className={racers?'race-lines':undefined}>
        <div ref={viewport} className="passage" aria-hidden="true">{letters}</div>
        {racers && <RaceCursors racers={racers} viewport={viewport} start={start} cursor={cursor}/>}
      </div>
      {!watching && <>
      <input ref={input} aria-label="Type the passage" aria-describedby="next-letter" disabled={locked}
        onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
        value={text.slice(0,cursor)} onChange={e=>{
          const value=e.target.value
          if(value.length===cursor-1) press('Backspace')
          if(value.length===cursor+1 && value.startsWith(text.slice(0,cursor))) press(value[cursor])
        }}
        onSelect={e=>e.currentTarget.setSelectionRange(cursor,cursor)}
        onKeyDown={e=>{
          if(e.key==='Backspace'){e.preventDefault();press(e.key)}
          if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))e.preventDefault()
        }}
        onPaste={e=>e.preventDefault()} onDrop={e=>e.preventDefault()}
        autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text text-base" />
      <div id="next-letter" className="text-sm font-semibold mt-3">
        {locked?'':wrong?'Try again · '+label:!focused?(quiet?'Tap the passage to focus':'Tap the passage or use the keys below'):cursor===0?'Start typing · '+label:quiet?'':'Next · '+label}
      </div>
      </>}
    </div>
    {!watching && !quiet && <div className="key-map" role="group" aria-label="On-screen keyboard">
      {['1234567890','qwertyuiop','asdfghjkl','zxcvbnm,.','!? '].map(row=>
        <div key={row}>
          {row.split('').map(key=>{
            const char=next && /[A-Z]/.test(next)?key.toUpperCase():key
            return <button type="button" key={key} disabled={locked}
              aria-label={key===' '?'Space':'Type '+char}
              className={next===char?'lit':errors[key]?'tricky':''}
              onMouseDown={e=>e.preventDefault()}
              onClick={()=>tapKey(char)}>{key===' '?'space':char}</button>
          })}
          {row.endsWith(' ') && <button type="button" disabled={locked} aria-label="Backspace"
            onMouseDown={e=>e.preventDefault()} onClick={()=>tapKey('Backspace')}>⌫</button>}
        </div>)}
    </div>}
  </>
})

export function PaceGraph({samples}:{samples:number[]}) {
  const max=Math.max(40,...samples)
  const points=samples.map((v,i)=>`${i*300/Math.max(10,samples.length-1)},${58-v/max*54}`).join(' ')
  return <svg viewBox="0 0 300 62" className="w-full" role="img" aria-label={'Speed graph. Peak '+Math.max(0,...samples)+' words per minute.'}>
    <path d="M0 12H300M0 35H300M0 58H300" stroke="#ffffff26" strokeDasharray="3 4"/>
    <polyline fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={points}/>
  </svg>
}
