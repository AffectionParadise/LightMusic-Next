// 仅供本人在官网手动登录。测试只操作轻音主窗口，不接触平台页面、凭据或个人列表。
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { showWebsiteLogin } from './account-qr.mjs'

if (process.argv.length !== 3 || process.argv[2] !== '--login') {
  console.log('node tests/live/netease-website-login.mjs --login')
  process.exit(0)
}
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-nc-website-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
delete env.DEBUG
let app, main
let step = 'launch'
const row = '.source-account[data-account="NC"]'
const nav = 'aside .account-nav[data-source="NC"]'
const check = (ok, name) => {
  if (!ok) {
    step = name
    throw Error(name)
  }
}
async function launch(background = false) {
  const options = background ? { ...env, LIGHTMUSIC_TEST_WINDOWS: 'hidden' } : env
  app = await electron.launch({ env: options, args: [resolve('.'), '--mute-audio'] })
  main = await app.firstWindow()
  await main.waitForSelector('main')
  check(await app.evaluate(({ app }, path) => app.getPath('userData') === path, profile.path), 'profile')
  main.setDefaultTimeout(12000)
}

// status 只读本地快照，禁止代替产品发起 check 或读取网站返回的数据。
async function snapshot() {
  return main.evaluate(async ({ row, nav }) => {
    const a = (await window.light.sourceAccount({ op: 'status' })).accounts.find(a => a.source === 'NC')
    const node = document.querySelector(row)
    const side = document.querySelector(nav)
    const profile = node?.querySelector('.account-name > span')
    const img = node?.querySelector('.account-avatar img[data-ready]')
    return {
      phase: a?.phase,
      verifying: a?.officialLogin === 'pending',
      delayed: !!a?.retryAt,
      temporary: a?.temporary,
      checked: a?.checked,
      error: !!node?.getAttribute('data-login-error'),
      signedIn: node?.getAttribute('data-phase') === 'active' && !node.querySelector('.account-qr') &&
        !!a?.name && profile?.textContent === a.name && !!node.querySelector('.account-name small'),
      sidebar: !!a?.name && side?.getAttribute('data-tip') === a.name,
      portrait: a?.avatar ? img?.getAttribute('src') === a.avatar && img.naturalWidth > 0
        ? 'ready' : 'waiting' : node?.querySelector('.account-avatar')?.textContent === Array.from(a?.name || '')[0]
        ? 'initial' : 'waiting'
    }
  }, { row, nav })
}

async function waitForActive(restart) {
  step = restart ? 'automatic restore' : 'automatic verification'
  const until = Date.now() + (restart ? 90000 : 300000)
  let last
  do {
    const s = await snapshot()
    check(!s.temporary, 'session only, storage unavailable')
    if (s.phase === 'active' && s.temporary === false) return s
    if (!restart || s.phase !== 'guest') check(['pending', 'active'].includes(s.phase), 'login ended before verification')
    const status = [s.phase, s.delayed, s.error].join(' ')
    if (status !== last) {
      console.log('STATE', s.phase, s.delayed ? 'retry scheduled' : '', s.error ? 'verification error' : '')
      last = status
    }
    await sleep(400)
  } while (Date.now() < until)
  throw Error(step)
}

async function checkUi(label) {
  step = label + ' UI sync'
  await main.locator(row + '[data-phase="active"]').waitFor()
  await main.locator(nav).waitFor({ state: 'attached' })
  await main.locator(row).scrollIntoViewIfNeeded()
  const until = Date.now() + 15000
  let s = await snapshot()
  while ((!s.signedIn || !s.sidebar || s.portrait === 'waiting') && Date.now() < until) {
    await sleep(300)
    s = await snapshot()
  }
  check(s.signedIn && s.sidebar, label + ' identity sync')
  console.log('PASS', label, 'verified name in account row and sidebar')
  if (s.portrait === 'waiting') {
    console.error('FAIL', label, 'avatar')
    process.exitCode = 1
  } else console.log('PASS', label, 'avatar', s.portrait)
}

try {
  await launch()
  check((await snapshot()).phase === 'guest', 'expected guest')
  await app.evaluate(({ app }) => {
    const audit = { opened: 0, shown: false, closeRequested: false, closed: false }
    globalThis.websiteAudit = audit
    app.on('browser-window-created', (_, child) => {
      if (!child.getParentWindow()) return
      audit.opened++
      child.on('show', () => {
        audit.shown = URL.parse(child.webContents.getURL())?.origin === 'https://music.163.com'
      })
      child.on('close', () => { audit.closeRequested = true })
      child.on('closed', () => { audit.closed = true })
    })
  })
  const audit = () => app.evaluate(() => globalThis.websiteAudit)
  step = 'website presentation'
  await showWebsiteLogin(main, 'NC')
  const deadline = Date.now() + 20000
  while (!(await audit()).shown && Date.now() < deadline && !(await audit()).closed) await sleep(150)
  check((await audit()).shown && (await snapshot()).verifying, 'website not visible')
  console.log('READY NetEase website. Complete login there and leave the window open.')
  const signedIn = await waitForActive(false)
  const win = await audit()
  check(win.opened === 1 && win.closed && !win.closeRequested && app.windows().length === 1, 'automatic close')
  console.log('PASS website closed automatically without a close request')
  step = 'session storage'
  check(statSync(join(profile.path, 'source-session-NC.bin')).size > 0, step)
  await checkUi('settings')
  const pid = app.process().pid
  step = 'restart'
  await app.close()
  app = undefined
  const restarted = Date.now()
  await launch(true)
  check(app.process().pid !== pid, 'process not replaced')
  let extra = app.windows().length !== 1
  app.on('window', () => { extra = true })
  const restored = await waitForActive(true)
  check(restored.checked >= restarted && restored.checked > signedIn.checked, 'missing fresh identity check')
  await main.locator(nav).waitFor()
  await main.locator('.account-login-trigger').click()
  await checkUi('restored dialog')
  check(!extra && app.windows().length === 1, 'unexpected sign-in window on restart')
  console.log('PASS new process, same encrypted profile, fresh identity check and no website window')
} catch {
  // 框架异常可能附带页面地址、DOM 片段或启动参数，只输出预定义的失败步骤。
  console.error('FAIL', step)
  process.exitCode = 1
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
    console.log('CLEAN isolated profile removed')
  }
}
