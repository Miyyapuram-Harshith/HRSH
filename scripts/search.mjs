import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {metadata, origin, publicPaths} from '../src/data/seo.ts'
const template=await readFile('dist/index.html','utf8')
const escapeHtml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
await mkdir('dist/games',{recursive:true})
for(const path of publicPaths) {
  const {title,description,url,schema}=metadata(path)
  const tags=`<title>${escapeHtml(title)}</title>
    <link rel="canonical" href="${url}" />
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="index, follow" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${url}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <script id="page-schema" type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>`
  const links=path==='/'||path==='/games'?publicPaths.filter(p=>p.startsWith('/games/')).map(p=>`<a href="${p}">${escapeHtml(metadata(p).schema.name)}</a>`).join(' · '):'<a href="/games">All games</a>'
  const html=template.replace(/<title>[^]*?<\/title>|<meta (?:name="(?:description|keywords|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>|<script type="application\/ld\+json">[^]*?<\/script>/g,'')
    .replace('</head>',tags+'</head>')
    .replace('<div id="root"></div>',`<div id="root"><h1>${escapeHtml(schema.name)}</h1><p>${escapeHtml(description)}</p>${links}</div>`)
  if(!html.includes('id="page-schema"'))throw Error('Missing metadata for '+path)
  await writeFile('dist'+(path==='/'?'/index':path)+'.html',html)
}
await writeFile('dist/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${publicPaths.map(path=>'<url><loc>'+origin+path+'</loc></url>').join('\n')}
</urlset>`)
console.log('Generated '+publicPaths.length+' public pages and sitemap')
