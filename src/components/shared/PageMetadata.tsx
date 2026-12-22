import {useEffect} from 'react'
import {useLocation} from 'react-router-dom'
import {metadata} from '../../data/seo'
import {GameRegistry} from '../../engine/GameRegistry'

export function PageMetadata() {
  const {pathname}=useLocation()
  useEffect(()=>{
    const game=pathname.startsWith('/games/')?GameRegistry.getBySlug(pathname.slice(7)):null
    const meta=metadata(game?'/games/'+game.slug:pathname)
    document.title=meta.title
    document.querySelector('link[rel="canonical"]')?.setAttribute('href',meta.url)
    for(const [key,value] of Object.entries({
      description:meta.description,robots:meta.robots,'og:url':meta.url,'og:title':meta.title,
      'og:description':meta.description,'twitter:title':meta.title,'twitter:description':meta.description
    })) document.querySelector(`meta[name="${key}"],meta[property="${key}"]`)?.setAttribute('content',value)
    const script=document.querySelector('script[type="application/ld+json"]')
    if(script)script.textContent=JSON.stringify(meta.schema)
  },[pathname])
  return null
}
