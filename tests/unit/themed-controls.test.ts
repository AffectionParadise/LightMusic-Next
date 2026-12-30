import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

// 真实目录和规则与项目共用。此处的样本只含标准 JSX，完整 TS 配置与解析器另做集成验证。
const eslint = new ESLint({ overrideConfigFile: 'scripts/lint/ui.config.mjs' })
const controlProbe = 'src/renderer/src/features/ControlProbe.tsx'
const foliaProbe = 'src/folia/Probe.jsx'
const mainProbe = 'src/main/probe.ts'

it('按实际源码目录加载主题控件与原生对话框规则', async () => {
  const [renderer, folia, main] = await Promise.all(
    [controlProbe, foliaProbe, mainProbe].map(path => eslint.calculateConfigForFile(path))
  )
  expect(renderer.rules['lightmusic/themed-controls']).toEqual([2])
  expect(folia.rules['lightmusic/themed-controls']).toEqual([2])
  expect(main.rules['lightmusic/themed-controls']).toBeUndefined()
  expect(main.rules['no-restricted-syntax'][0]).toBe(2)
})

it('keeps browser-only widgets out of renderer features while allowing themed controls', async () => {
  const lint = async (children: string) => {
    const [result] = await eslint.lintText('<>' + children + '</>', { filePath: controlProbe })
    return result.messages.map((message) => message.ruleId)
  }
  expect(
    await lint(`
    <input /><textarea /><input type="checkbox" /><select /><progress /><meter />
    <input hidden type="file" /><input type="range" style={rangeStyle(0.5)} />
    <div className="filter"><input type="search" /></div>
    <div style={rangeStyle(0.5)}><input type="range" /></div>
    <ClearField searchIcon="search" /><SpinnerField /><TimeField /><DatePicker />
  `)
  ).toEqual([])
  const unsupported = [
    '<input type="search" placeholder="书名或主播" />',
    '<input type="number" />',
    '<input type="color" />',
    '<input type="date" />',
    '<input type="time" />',
    '<input type="datetime-local" />',
    '<input type={kind} />',
    '<input type="range" />',
    '<input type="range" style={{ width: 200 }} />',
    '<input type="file" />',
    '<input type="file" hidden={false} />',
    '<select multiple />',
    '<datalist />',
    '<input list="recent" />',
    '<button {...{title: "native"}} />',
    '<input {...{type: "time"}} />',
    '<button style={{ outline: "auto" }} />',
    '<button style={{ appearance: "auto" }} />',
    '<button ref={el => { if (el) el.title = "native" }} />',
    '<button ref={el => el?.setAttributeNS(null, "TITLE", "native")} />',
    '<button onClick={() => alert("native")} />',
    '<button onClick={() => globalThis["prompt"]("native")} />',
    '<button onClick={() => window.confirm("native")} />',
    '<video controls />',
    '<dialog />',
    '<button title="native">Help</button>',
    '<svg><title>native</title></svg>',
    '<button onClick={() => window.alert("native")}>Help</button>',
    '<button ref={el => el?.setAttribute("title", "native")}>Help</button>'
  ]
  expect(await lint(unsupported.join('\n'))).toEqual(unsupported.map(() => 'lightmusic/themed-controls'))
})

it('distinguishes browser dialogs and DOM titles from application data and OS file pickers', async () => {
  const [ui] = await eslint.lintText(`
    const help = { title: 'native' }
    export const item = <button {...help} />
    export const action = (confirm) => confirm()
    export const details = <Card title="metadata" />
    win.document.title = track.title
    const button = document.createElement("button")
    button.title = "native"
  `, { filePath: controlProbe })
  expect(ui.messages.map(m => m.line)).toEqual([3, 8])
  const [main] = await eslint.lintText('dialog.showOpenDialog({})\ndialog.showMessageBox({})', {
    filePath: mainProbe
  })
  expect(main.messages.map(m => m.line)).toEqual([2])
})

it('checks the local binding of a reused slider fill in renderer and Folia controls', async () => {
  for (const filePath of ['src/renderer/src/ui/Probe.tsx', foliaProbe]) {
    const [result] = await eslint.lintText(
      `
      const style = rangeStyle(0.5)
      export const slider = <input type="range" style={style} />
      export function custom(style) { return <input type="range" style={style} /> }
      export const wrong = <input type="range" style={other} />
      const other = { width: 30 }
      export const hint = <span title="native" />
      `,
      { filePath }
    )
    expect(result.messages.map(({ line, ruleId }) => [line, ruleId])).toEqual([
      [4, 'lightmusic/themed-controls'],
      [5, 'lightmusic/themed-controls'],
      [7, 'lightmusic/themed-controls']
    ])
  }
})
