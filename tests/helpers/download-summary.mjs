import {readdirSync,readFileSync,appendFileSync} from 'node:fs'
import {join} from 'node:path'
const root='.scratch/runs/reports'
const file=readdirSync(root).filter(f=>f.startsWith('download-center-'+process.platform+'-')).sort().at(-1)
const {rows}=JSON.parse(readFileSync(join(root,file),'utf8'))
const result=rows.map(row=>{
 if(row.scope==='catalogue')return row.src+(row.count?'C':'-')
 const match=row.tried?.find(i=>i.direct?.integrity)
 const j=match?.direct
 return row.src+([j&&'D',j?.pause?.restored&&'R',row.switch?.integrity&&'S',match?.upgrade?.integrity&&'U',j?.tags?.title&&'T',j?.lyrics?.length&&'L'].filter(Boolean).join('')||'-')
}).join(' ')
console.log(result)
if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,(process.platform==='darwin'?'macos':'linux')+'='+result+'\n')
if(rows.length!==19||rows.some(r=>r.error&&r.tried?.length))process.exitCode=1
