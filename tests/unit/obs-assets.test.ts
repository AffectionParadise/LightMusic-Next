import { expect, it } from 'vitest'
import { createObsCss, obsSlots, readObsCss } from '../../src/shared/obsAssets'

const still='data:image/png;base64,iVBORw0KGgo='
const gif='data:image/gif;base64,'+btoa('GIF89a'+'123456'.repeat(40))
const parse=(css:string)=>readObsCss({getPropertyValue(name){
  return css.split(name+': ')[1]?.split(';\n')[0]??''
}})
it('transfers all four Folia properties including two independent packs without paths',()=>{
  const {css,count,flattened}=createObsCss({background:[{still}],portrait:[{still,animated:gif}],
    emojis:[{still},{still,animated:gif}],avatars:[{still}]})!
  expect(count).toBe(5)
  expect(flattened).toBe(0)
  const result=parse(css)
  expect(result.portrait?.url).toBe(gif)
  expect(result.background?.url).toBe(still)
  expect(result.avatars[0].url).toBe(still)
  expect(result.emojis.map(v=>v.url)).toEqual([still,gif])
  expect(css).not.toMatch(/file:|https?:|blob:/)
})

it('counts outer pack bytes, flattens animations before exceeding the budget and never drops silently',()=>{
  const cfg={avatars:[{still,animated:gif}]}
  const full=createObsCss(cfg)!
  const small=createObsCss(cfg,full.css.length-1)!
  expect(small.flattened).toBe(1)
  expect(parse(small.css).avatars[0].url).toBe(still)
  expect(()=>createObsCss(cfg,small.css.length-1)).toThrow('size')
  expect(()=>createObsCss({emojis:Array(33).fill({still})})).toThrow('image')
  expect(createObsCss({})).toBeUndefined()
})

it('isolates malformed CSS, unsafe URL schemes, unsupported MIME types and oversized lists',()=>{
  for(const invalid of ['https://example.invalid','file:///disk','data:image/svg+xml;base64,PHN2Zz4=','data:text/html;base64,QQ==']){
    const pack=btoa(JSON.stringify([{url:invalid},{url:still}]))
    const data=readObsCss({getPropertyValue:name=>name===obsSlots.background?'url("'+invalid+'")':
      name===obsSlots.avatars?'"'+pack+'"':name===obsSlots.emojis?'%%%':'url('+still+')'})
    expect(data.background).toBeUndefined()
    expect(data.portrait?.url).toBe(still)
    expect(data.avatars.map(v=>v.url)).toEqual([still])
    expect(data.emojis).toEqual([])
    expect(()=>createObsCss({portrait:[{still:invalid}]})).toThrow()
  }
  const large=btoa(JSON.stringify(Array(33).fill({url:still})))
  expect(readObsCss({getPropertyValue:()=>large}).emojis).toEqual([])
})
