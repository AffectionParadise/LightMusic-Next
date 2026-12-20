import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

it('keeps browser-only widgets out of renderer features while allowing themed controls', async () => {
  const eslint = new ESLint()
  const lint = async (children: string) => {
    const [result] = await eslint.lintText('<>' + children + '</>', {
      filePath: 'src/renderer/src/features/ControlProbe.tsx'
    })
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
    '<video controls />',
    '<dialog />'
  ]
  expect(await lint(unsupported.join('\n'))).toEqual(unsupported.map(() => 'lightmusic/themed-controls'))
})
