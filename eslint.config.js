import ts from 'typescript-eslint'

// Ordinary text fields, buttons, selects, switches and meters are themed by
// forms.css. Other Chromium widgets need an explicit LightMusic design first.
const styledTypes = new Set(['text', 'url', 'password', 'tel', 'email', 'radio', 'checkbox', 'hidden'])
const themedControls = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const file = context.filename.replaceAll('\\', '/')
    return {
      'CallExpression[callee.property.name="reportValidity"]'(node) {
        context.report({ node, message: '请使用 ValidatedForm 或行内校验，避免浏览器原生校验气泡。' })
      },
      'CallExpression[callee.property.name="setAttribute"]'(node) {
        if (node.arguments[0]?.value?.toLowerCase?.() === 'title')
          context.report({ node, message: '动态提示使用 data-tip 并提供可访问名称。' })
      },
      'CallExpression[callee.object.name="window"]'(node) {
        if (['alert', 'confirm', 'prompt'].includes(node.callee.property.name))
          context.report({ node, message: '请使用应用内提示、确认框或输入弹层。' })
      },
      JSXOpeningElement(node) {
        const tag = node.name.name
        const attr = (name, el = node) => el.attributes.find((a) => a.name?.name === name)
        const reject = (message) => context.report({ node, message })
        if (tag === 'title' || (/^[a-z]/.test(tag) && attr('title')))
          reject('请使用 data-tip 或 iconHint。iframe 用 aria-label 提供文档名称。')
        if (
          ['input', 'textarea', 'select', 'SpinnerField'].includes(tag) &&
          (attr('required') || attr('pattern') || attr('minLength') || tag === 'SpinnerField' ||
            ['email', 'url'].includes(attr('type')?.value?.value))
        ) {
          const form = context.sourceCode.getAncestors(node).findLast(
            (parent) => parent.type === 'JSXElement' && parent.openingElement.name.name === 'form'
          )
          if (form && !attr('noValidate', form.openingElement))
            reject('带输入约束的表单请复用 ValidatedForm，或用 noValidate 配合行内校验。')
        }
        // Attribute spreads include iconHint, gallery shortcuts and helpTip.
        // Dynamic content and responsive captions also need a rendered check.
        if (tag === 'button' && !node.attributes.some((a) => a.type === 'JSXSpreadAttribute')) {
          const children = node.parent.children.filter((c) => c.type !== 'JSXText' || c.value.trim())
          const glyph = children.length === 1 && children[0].openingElement?.name.name
          if (
            ['svg', 'Icon', 'Glyph', 'ControlIcon', 'PlaybackToggleIcon'].includes(glyph) &&
            !attr('aria-label') && !attr('aria-labelledby')
          )
            reject('纯图标按钮需要无障碍名称。使用 iconHint 或 aria-label，工具提示会复用该名称。')
        }
        if (tag === 'datalist' || (tag === 'select' && (attr('multiple') || attr('size'))))
          reject('请使用主题下拉框、列表多选或自绘候选面板。')
        if ((tag === 'video' || tag === 'audio') && attr('controls')) reject('请复用播放器控制栏。')
        if (tag === 'dialog' && !attr('className')) reject('弹窗需提供主题样式和遮罩。')
        if (tag !== 'input') return
        const type = attr('type')
        if (!type) return
        const parent = node.parent.parent?.openingElement
        const wrapper = parent && attr('className', parent)?.value?.value
        const themed = (kind) =>
          styledTypes.has(kind) ||
          (kind === 'search' &&
            (file.endsWith('/ui/Inputs.tsx') ||
              /(?:^|\s)(hub-input|hist-search|filter)(?:\s|$)/.test(wrapper)))
        const value = type.value?.expression ?? type.value
        if (
          value?.type === 'ConditionalExpression' &&
          themed(value.consequent.value) &&
          themed(value.alternate.value)
        )
          return
        const kind = value?.value
        if (kind === 'file') {
          if (attr('hidden')?.value !== null) reject('请隐藏文件框，由主题按钮触发选择。')
        } else if (kind === 'number') {
          if (!/\/ui\/(Inputs|ExactValue)\.tsx$/.test(file))
            reject('请复用 Spinner、SpinnerField 或 ExactValue。')
        } else if (kind === 'range') {
          const hasRangeStyle = (el) => {
            const style = attr('style', el)?.value?.expression
            if (style?.type !== 'Identifier') return style?.callee?.name === 'rangeStyle'
            // A shared range may reuse one computed fill on the field and
            // readout. Accept only a const initialized by the same helper.
            for (let scope = context.sourceCode.getScope(el); scope; scope = scope.upper) {
              const binding = scope.set.get(style.name)
              if (!binding) continue
              const [decl] = binding.defs
              return decl?.parent?.kind === 'const' && decl.node.init?.callee?.name === 'rangeStyle'
            }
            return false
          }
          if (
            !/\/ui\/(Inputs|ColorPicker|Progress)\.tsx$/.test(file) &&
            !hasRangeStyle(node) &&
            !(parent && hasRangeStyle(parent))
          )
            reject('请复用 Slider 或传入 rangeStyle。')
        } else if (kind === 'search' && !themed(kind)) {
          reject('请复用带搜索图标的 ClearField，或使用已有的主题搜索栏。')
        } else if (!themed(kind)) {
          reject('请使用 TimeField、DatePicker、ColorButton 等已有控件。新类型需先在 ui 中实现主题样式。')
        }
      }
    }
  }
}

export default [
  ...ts.configs.recommended,
  {
    files: ['src/renderer/**/*.{ts,jsx,tsx}', 'src/folia/**/*.jsx'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { lightmusic: { rules: { 'themed-controls': themedControls } } },
    rules: { 'lightmusic/themed-controls': 'error' }
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } }
]
