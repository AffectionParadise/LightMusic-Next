import assert from 'node:assert/strict'

// 把输入与命令放在同一轮事件里，确保读到的是刚粘贴的内容，而非上一次的排版。
async function checkPlan({ frame, pick, waitFile }) {
  const immediate = (text, action) => frame.evaluate(([text, action]) => {
    const field = document.getElementById('lyrics')
    field.value = text
    field.dispatchEvent(new Event('input', { bubbles: true }))
    document.getElementById(action).click()
    return [!!window.J.ui.tap, window.J.ui.plan.lines.length]
  }, [text, action])
  await frame.locator('#lyrics').fill('')
  await frame.waitForFunction(() => !window.J.ui.plan.lines.length)
  const sync = await immediate('清晨\n微光', 'btnTap')
  if (sync[0]) await frame.locator('#tapStop').click()
  const ae = await pick('latest.json')
  await immediate('远山\n灯火\n白云', 'btnAE')
  const lines = JSON.parse(await waitFile(ae)).lines.length
  const lrc = await pick('latest.lrc')
  await immediate('叶落\n飞絮', 'btnLRC')
  const text = (await waitFile(lrc)).toString()
  console.log('粘贴后立即同步、AE 行数、LRC 末行', sync, lines, text.includes('飞絮'))
  assert.deepEqual([sync, lines, text.includes('飞絮')], [[true, 2], 3, true])
}

async function checkOrder({ frame }) {
  const result = await frame.evaluate(async () => {
    const open = (id, file) => {
      const list = new DataTransfer()
      list.items.add(file)
      const input = document.getElementById(id)
      input.files = list.files
      input.dispatchEvent(new Event('change'))
    }
    const project = lyrics => new File([JSON.stringify({ lyrics })], 'sample.json')
    const observed = []
    for (const id of ['fileProject', 'fileLrc']) {
      const gate = Promise.withResolvers()
      const file = id === 'fileProject' ? project('旧工程') : new File(['旧歌词'], 'old.txt')
      const key = id === 'fileProject' ? 'text' : 'arrayBuffer'
      const read = file[key].bind(file)
      const ready = Promise.withResolvers()
      file[key] = async () => {
        const data = await read()
        ready.resolve()
        await gate.promise
        return data
      }
      open(id, file)
      await ready.promise
      open('fileProject', project('新工程' + id))
      for (let i = 0; i < 90 && window.J.ui.project.lyrics !== '新工程' + id; i++)
        await new Promise(requestAnimationFrame)
      const entered = window.J.ui.project.lyrics
      gate.resolve()
      await new Promise(requestAnimationFrame)
      observed.push([entered, window.J.ui.project.lyrics, window.J.prompting()])
    }
    return observed
  })
  console.log('旧工程和旧歌词迟到', result)
  assert.deepEqual(result, ['fileProject', 'fileLrc'].map(id => ['新工程' + id, '新工程' + id, false]))
}

async function checkResolution({ frame, w, pick, waitFile }) {
  await frame.locator('[data-tab=out]').click()
  await frame.locator('#outRes').selectOption('1440')
  await frame.locator('.rngFrom:visible').first().selectOption('0')
  await frame.locator('#modeMobile').click()
  assert.equal(await frame.locator('#eRes').inputValue(), '1440')
  const movie = await pick('compact.mp4')
  await w.locator('.pv-top button.primary').click()
  const bytes = await waitFile(movie)
  // 读取实际影片的视频轨样本描述。AVC 的像素宽高位于类型标识后第 28、30 字节。
  const track = bytes.indexOf('stsd', bytes.indexOf('moov'))
  assert.ok(track > 0)
  const type = track + 16
  assert.match(bytes.toString('ascii', type, type + 4), /^(avc1|avc3|hvc1|hev1|av01)$/)
  const size = [bytes.readUInt16BE(type + 28), bytes.readUInt16BE(type + 30)]
  console.log('紧凑模式 1440p 实际视频轨', size)
  assert.deepEqual(size, [2560, 1440])
}

export async function checkPublish(context) {
  await context.frame.locator('#modePro').click()
  await checkResolution(context)
  await context.frame.locator('#modePro').click()
  await context.frame.locator('[data-tab=out]').click()
  await context.frame.locator('.rngFrom:visible').first().selectOption('-1')
  assert.equal(await context.frame.evaluate(() => window.J.ui.project.exportRange), null)
  await checkPlan(context)
  await checkOrder(context)
}
