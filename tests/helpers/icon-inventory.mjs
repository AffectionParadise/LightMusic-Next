import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import * as lucide from 'lucide-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const read = (file) => readFileSync(file, 'utf8')
const list = (dir, ext) =>
  readdirSync(dir, { recursive: true })
    .filter((file) => ext.test(file))
    .map((file) => join(dir, file))
const image = (name, svg) => ({
  name,
  src: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
})

// 读取真实导入，排除注释字符串，并检查 JSX 实际属性和别名。
function libraryIcons() {
  const names = new Set()
  for (const file of list('src/renderer/src', /\.tsx?$/)) {
    const text = read(file)
    if (!text.includes('lucide-react')) continue
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    const local = new Set()
    for (const decl of ast.statements) {
      if (!ts.isImportDeclaration(decl) || decl.moduleSpecifier.text !== 'lucide-react') continue
      const bindings = decl.importClause?.namedBindings
      if (!bindings || !ts.isNamedImports(bindings) || decl.importClause.isTypeOnly) continue
      for (const item of bindings.elements) {
        if (item.isTypeOnly) continue
        const name = (item.propertyName || item.name).text
        assert.doesNotMatch(name, /^(Ellipsis(Vertical)?|MoreHorizontal|MoreVertical)(Icon)?$/, file + ': use solid dots')
        names.add(name)
        local.add(item.name.text)
      }
    }
    function check(node) {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        local.has(node.tagName.getText())
      ) {
        for (const prop of node.attributes.properties) {
          if (ts.isJsxAttribute(prop) && prop.name.text === 'fill') {
            assert.equal(prop.initializer?.text, 'none', file + ': ' + node.getText())
          }
        }
      }
      ts.forEachChild(node, check)
    }
    check(ast)
  }
  return [...names]
    .sort()
    .map((name) => image(name, renderToStaticMarkup(createElement(lucide[name], { strokeWidth: 1.8 }))))
}

export function iconInventory() {
  return { ...projectArtwork(), library: libraryIcons() }
}

export function projectArtwork() {
  const root = resolve('resources/icon')
  const controls = resolve('src/renderer/src/ui/Controls.tsx')
  const source = read(controls)
  const files = new Set()
  const groups = [...source.matchAll(/import \* as (\w+) from '(\.\/icons\/\w+)'/g)]
  const keys = source.match(/const art = \{([^}]+)\}/)[1].split(',').map(key => key.trim()).filter(Boolean)
  assert.deepEqual(keys.sort(), groups.map(([, name]) => '...' + name).sort())
  const names = new Set()
  const icons = []
  for (const [, , location] of groups) {
    const entry = resolve(dirname(controls), location + '.ts')
    const registry = ts.createSourceFile(entry, read(entry), ts.ScriptTarget.Latest, true)
    for (const item of registry.statements) {
      assert(ts.isExportDeclaration(item) && !item.isTypeOnly && ts.isNamedExports(item.exportClause), entry)
      const spec = item.moduleSpecifier.text
      assert.match(spec, /\.svg\?inline$/)
      const file = resolve(dirname(entry), spec.slice(0, -'?inline'.length))
      for (const key of item.exportClause.elements) {
        assert.equal(key.propertyName?.text, 'default')
        const name = key.name.text
        assert(!names.has(name), 'Duplicate icon key: ' + name)
        assert(!files.has(file), 'Duplicate registration: ' + name)
        names.add(name)
        files.add(file)
        icons.push(image(name, read(file)))
      }
    }
  }
  const labels = []
  for (const path of list(root, /\.svg$/)) {
    const key = relative(root, path).replaceAll('\\', '/')
    if (/^(brand|source|format|quality)\//.test(key)) labels.push(image(key, read(path)))
    else assert(files.has(path), 'Unregistered glyph: ' + key)
  }
  return { icons, labels }
}

export async function verifySheet(w, out, name, icons, background, foreground, signatures) {
  // 每页最多采集原倍率 12 行表面的物理像素。清单和特征映射仍覆盖所有页面与图标库。
  const rowsPerPage = await w.evaluate(() => Math.max(1, Math.floor(12 / Math.max(1, devicePixelRatio ** 2))))
  const pageSize = 8 * rowsPerPage
  const rows = []
  for (let start = 0; start < icons.length; start += pageSize) {
    const sample = await w.evaluate(
      async ({ icons, background, foreground, signatures }) => {
        document.getElementById('glyph-sheet')?.remove()
        const sheet = document.createElement('div')
        sheet.id = 'glyph-sheet'
        Object.assign(sheet.style, {
          position: 'absolute',
          top: '0',
          left: '0',
          width: '100%',
          zIndex: 100000,
          background,
          color: foreground,
          display: 'grid',
          gridTemplateColumns: 'repeat(8,1fr)',
          gridAutoRows: '64px',
          alignContent: 'start'
        })
        const rows = []
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        for (const { name, src } of icons) {
          const img = new Image()
          img.src = src
          await img.decode()
          const xml = new DOMParser().parseFromString(atob(src.split(',')[1]), 'image/svg+xml')
          const svg = xml.documentElement
          const skip = name === 'previousSolid' || name === 'nextSolid'
          const transport = skip || name === 'playSolid' || name === 'pauseSolid'
          const selected = ['favorited', 'starredTheme', 'starredStyle', 'stylePinned', 'pinned'].includes(name)
          const compositeDots = [
            'batchJobs', 'entityActions', 'jobActions', 'manageDownloads', 'manageHistory',
            'miniTools', 'playlistActions', 'selectionMenu'
          ].includes(name)
          const paint = transport || name === 'more'
            ? { fill: 'currentColor', stroke: null }
            : {
                fill: 'none',
                stroke: 'currentColor',
                'stroke-linejoin': 'round',
                'stroke-linecap': 'round'
              }
          for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', ...paint })) {
            if (svg.getAttribute(k) !== v) throw Error(name + ': ' + k)
          }
          const fills = svg.querySelectorAll('[fill]:not([fill="none"])')
          const dotGroup = compositeDots ? svg.querySelector('g[fill="currentColor"][stroke="none"]') : null
          if (
            fills.length !== (selected || compositeDots ? 1 : 0) ||
            (compositeDots && !dotGroup) ||
            (selected && !fills[0].matches('path[fill="currentColor"]'))
          )
            throw Error(name + ': unexpected fill')
          if (
            [...svg.querySelectorAll('[stroke]:not([stroke="currentColor"])')].some((el) => el !== dotGroup) ||
            svg.querySelector('image,style,text,filter,linearGradient,radialGradient')
          )
            throw Error(name + ': unsupported paint')
          const dots = name === 'more' ? svg : dotGroup
          if (dots && (dots.children.length !== 3 || [...dots.children].some((el) => el.localName !== 'circle')))
            throw Error(name + ': expected three solid circles')
          const cell = document.createElement('div')
          cell.style.cssText =
            'display:flex;align-items:center;justify-content:center;flex-direction:column;gap:3px;font:11px/15px sans-serif'
          const strip = document.createElement('div')
          strip.style.cssText = 'display:flex;align-items:center;gap:10px'
          cell.append(strip, name)
          sheet.append(cell)
          const area = {}
          for (const size of [16, 24, 32]) {
            canvas.width = canvas.height = size
            ctx.drawImage(img, 0, 0, size, size)
            const pixels = ctx.getImageData(0, 0, size, size).data.filter((_, j) => j % 4 === 3)
            const alpha = (x, y) => pixels[Math.floor((y * size) / 24) * size + Math.floor((x * size) / 24)]
            if (dots) {
              for (const dot of dots.children) {
                const center = alpha(+dot.getAttribute('cx'), +dot.getAttribute('cy'))
                if (center < (name === 'more' ? 230 : 72)) throw Error(name + ': hollow dot at ' + size)
              }
              if (name === 'more' && (alpha(8, 12) || alpha(16, 12)))
                throw Error(name + ': merged dots at ' + size)
            }
            if (transport && (alpha(12, 1) || alpha(12, 22.5) || alpha(1, 12) || alpha(23, 12)))
              throw Error(name + ': unexpected outer ring at ' + size)
            if (name === 'playSolid' && alpha(12, 12) < 240) throw Error('Hollow play at ' + size)
            if (name === 'pauseSolid' && (alpha(7, 12) < 240 || alpha(12, 12) || alpha(17, 12) < 240))
              throw Error('Pause bars merged or missing at ' + size)
            if (skip) {
              // 双向采样三角形、透明间隙和末端竖条。
              const sample = (x) => alpha(name === 'nextSolid' ? x : 24 - x, 12)
              if (sample(10) < 240 || sample(16.6) > 20 || sample(19.2) < 180)
                throw Error(name + ': triangle and end bar merged or missing at ' + size)
            }
            if (['play', 'previous', 'next', 'favorite', 'pin'].includes(name) && alpha(12, 12) > 32)
              throw Error(name + ': outline center filled at ' + size)
            const corner = name === 'starredStyle' || name === 'stylePinned'
            if (name === 'pinStyle' && alpha(16, 15) > 32) throw Error('pinStyle: outline center filled at ' + size)
            if (
              selected &&
              alpha(corner ? 16 : 12, corner ? 15 : 12) < 240
            )
              throw Error(name + ': missing selected fill at ' + size)
            area[size] = Math.round(pixels.reduce((sum, v) => sum + v, 0) / 255)
            if (
              area[size] < size * size * 0.015 ||
              area[size] > size * size * 0.85 ||
              (size === 16 && area[size] <= 4)
            )
              throw Error(name + ': coverage ' + size)
            if (signatures) {
              const signature = pixels.join(',')
              if (signatures.has(signature))
                throw Error(name + ' duplicates ' + signatures.get(signature) + ' at ' + size + ' px')
              signatures.set(signature, name)
            }
            const glyph = document.createElement('i')
            glyph.className = 'control-icon'
            Object.assign(glyph.style, {
              maskImage: 'url("' + src + '")',
              width: size + 'px',
              height: size + 'px'
            })
            strip.append(glyph)
          }
          rows.push({ name, area })
        }
        document.body.append(sheet)
        for (const glyph of sheet.querySelectorAll('i')) {
          const css = getComputedStyle(glyph)
          if (
            css.maskImage === 'none' ||
            css.backgroundColor !== getComputedStyle(sheet).color ||
            glyph.clientWidth !== parseInt(glyph.style.width)
          )
            throw Error(glyph.parentNode.parentNode.textContent + ': CSS mask')
        }
        return rows
      },
      { icons: icons.slice(start, start + pageSize), background, foreground, signatures }
    )
    rows.push(...sample)
    const sheet = w.locator('#glyph-sheet')
    const page = start / pageSize + 1
    await sheet.screenshot({
      path: join(out, name + '-' + page + '.png'),
      scale: 'css',
      animations: 'disabled'
    })
  }
  writeFileSync(join(out, name + '.json'), JSON.stringify(rows, null, 2))
  return rows.length
}

export async function verifyLabels(w, labels) {
  await w.evaluate(async (items) => {
    for (const { name, src } of items) {
      const image = new Image()
      image.src = src
      await image.decode()
      if (!image.naturalWidth || !image.naturalHeight) throw Error('Empty badge ' + name)
    }
  }, labels)
}
