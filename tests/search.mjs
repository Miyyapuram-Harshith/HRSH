import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {publicPaths,origin} from '../src/data/seo.ts'
const sitemap=await readFile('dist/sitemap.xml','utf8')
for(const path of publicPaths){
  const page=await readFile('dist'+(path==='/'?'/index':path)+'.html','utf8')
  assert.ok(sitemap.includes('<loc>'+origin+path+'</loc>'))
  assert.equal(page.match(/rel="canonical"/g)?.length,1)
  assert.ok(page.includes('rel="canonical" href="'+origin+path+'"'))
  assert.equal(page.match(/name="description"/g)?.length,1)
  const schema=JSON.parse(page.match(/type="application\/ld\+json">([^]*?)<\/script>/)[1])
  assert.equal(schema.url,origin+path)
  if(path.startsWith('/games/'))assert.equal(schema['@type'],'VideoGame')
}
console.log('All '+publicPaths.length+' public pages passed')
