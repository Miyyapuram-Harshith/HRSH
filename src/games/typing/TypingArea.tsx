import { memo, useLayoutEffect, useRef, useState } from 'react'
import { usePlayerStore } from '../../stores/playerStore'

type Props = {ghost:number,errors:Record<string,number>,text:string,cursor:number,wrong:boolean,locked:boolean,quiet:boolean,press:(key:string)=>void}

export const TypingArea = memo(function TypingArea({ghost,errors,text,cursor,wrong,locked,quiet,press}:Props) {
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
    const box=viewport.current, caret=active.current
    if(box && caret) box.scrollTop=Math.max(0,caret.offsetTop-box.clientHeight/3)
  },[cursor,text])
  const label=next===' '?'Space':next
  return <>
    <div className={'type-window '+(wrong?'miss ':'')+(font==='serif'?'font-serif':font==='sans'?'font-sans':'font-mono')}>
      <div ref={viewport} className="passage" aria-hidden="true">
        {visible.split('').map((char,i)=>{
          const n=start+i
          return <span key={n} ref={n===cursor?active:null}
            className={(n<cursor?'ink':n===cursor?'current '+(options?.caretStyle??'line'):'')+(n===ghost?' pace-caret':'')}>
            {char===' ' && n===cursor?'·':char}
          </span>
        })}
      </div>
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
        {locked?'':!focused?'Tap the passage to focus':wrong?'Try again · '+label:cursor===0?'Start typing · '+label:quiet?'':'Next · '+label}
      </div>
    </div>
    {!quiet && <div className="key-map" aria-hidden="true">
      {['1234567890','qwertyuiop','asdfghjkl','zxcvbnm,.!?',' '].map(row=>
        <div key={row}>{row.split('').map(key=><kbd key={key} className={next?.toLowerCase()===key?'lit':errors[key]?'tricky':''}>{key===' '?'space':key}</kbd>)}</div>)}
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
