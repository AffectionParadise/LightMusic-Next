import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { _electron as electron } from 'playwright'
using profile=mkdtempDisposableSync(join(tmpdir(),'lm-credits-'))
const env={...process.env,LIGHTMUSIC_PROFILE:profile.path,LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio','--disable-audio-output']})
try {
  const w=await app.firstWindow(),win=await app.browserWindow(w)
  w.setDefaultTimeout(6500)
  const errors=[]
  w.on('pageerror',e=>errors.push(e.name))
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('header [data-icon=settings]').first().click()
  await w.locator('.pref-grid nav [data-page=about]').click()
  const wall=w.locator('.credit-wall')
  const trigger=wall.locator('> button')
  await trigger.click()
  const input=wall.locator('input')
  await input.fill('LightMusic')
  await input.press('Enter')
  await wall.locator('[data-credit=lightmusic]:focus').waitFor()
  await input.fill('furry-maimai-fork')
  await input.press('Enter')
  const a=await wall.locator('[data-credit]:focus').getAttribute('data-credit')
  await input.press('Enter')
  assert.notEqual(await wall.locator('[data-credit]:focus').getAttribute('data-credit'),a)
  await input.fill('___missing___')
  await input.press('Enter')
  await wall.getByRole('status').filter({hasText:'没有匹配项'}).waitFor()
  await wall.getByRole('button',{name:'找人',exact:true}).click()
  const target=await wall.getByRole('status').locator('strong').innerText()
  const cards=wall.locator('[data-credit]')
  const checkAlignment=async()=>{
    const problems=await cards.evaluateAll(list=>list.flatMap(card=>{
      const [badge,caption]=Array.from(card.children,node=>node.getBoundingClientRect())
      const edge=card.getBoundingClientRect().left
      const css=getComputedStyle(card)
      const start=edge+parseFloat(css.borderLeftWidth)+parseFloat(css.paddingLeft)
      const centers=(badge.top+badge.bottom-caption.top-caption.bottom)/2
      if (Math.abs(badge.left-start)>1 || Math.abs(centers)>1 ||
        Math.abs(caption.left-badge.right-parseFloat(css.columnGap))>1)
        return [card.dataset.credit]
      return []
    }))
    assert.deepEqual(problems,[],'贡献者头像和署名应从相同的内边距开始，垂直居中')
  }
  const names=await cards.evaluateAll(list=>list.map(item=>item.getAttribute('aria-label')))
  await checkAlignment()
  await cards.nth(names.findIndex(n=>n!==target)).click()
  await wall.getByRole('status').filter({hasText:'请再试一次'}).waitFor()
  await cards.nth(names.indexOf(target)).click()
  assert.equal(await wall.locator('[data-credit][aria-disabled=true] svg').count(),1)
  await checkAlignment()
  await wall.getByRole('button',{name:'重玩'}).click()
  assert.equal(await wall.locator('[data-credit][aria-disabled=true]').count(),0)
  for(let i=0;i<names.length;i++){
    const label=await wall.getByRole('status').locator('strong').innerText()
    await cards.nth(names.indexOf(label)).press('Enter')
  }
  await wall.getByRole('status').filter({hasText:'全部找到'}).waitFor()
  await w.evaluate(()=>window.light.send({type:'settings',patch:{language:'en',reduce:true,appearanceMode:'light'}}))
  await win.evaluate(b=>b.setContentSize(690,490))
  for(const zoom of [1,1.25,1.5,1.75,2]){
    await win.evaluate((b,z)=>b.webContents.setZoomFactor(z),zoom)
    await w.waitForTimeout(220)
    const overflow=await wall.evaluate(el=>[el,...el.querySelectorAll('.credit-grid,button')].filter(n=>n.scrollWidth>n.clientWidth+1)
      .map(n=>[n.className,n.textContent.slice(0,18),n.scrollWidth,n.clientWidth]))
    if(overflow.length)console.log('overflow',zoom,overflow.slice(0,4))
    assert.deepEqual(overflow,[],String(zoom))
    await checkAlignment()
  }
  await wall.getByRole('button',{name:'End',exact:true}).click()
  await trigger.press('Enter')
  await input.waitFor({state:'detached'})
  await trigger.press('Enter')
  await input.waitFor()
  assert.equal(await input.inputValue(),'')
  assert.deepEqual(errors,[])
  console.log('PASS',names.length,'credits, locate, alternate matches, attempt, restart, completion, zoom and reopen')
} finally { await app.close() }
