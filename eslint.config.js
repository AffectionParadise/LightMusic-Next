import ts from 'typescript-eslint'

// 普通输入框、按钮、选择框、开关和仪表由 forms.css 统一设定主题。其他 Chromium 控件需先设计轻音样式。
const styledTypes = new Set(['text', 'url', 'password', 'tel', 'email', 'radio', 'checkbox', 'hidden'])
const themedControls = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const file = context.filename.replaceAll('\\', '/')
    function binding(id) {
      for (let scope = context.sourceCode.getScope(id); scope; scope = scope.upper) {
        const variable = scope.set.get(id.name)
        if (variable) return variable.defs[0]
      }
    }
    const property = (expr) => (expr.computed ? expr.property?.value : expr.property?.name)
    function objectProps(expr) {
      if (expr?.type === 'Identifier') {
        const decl = binding(expr)
        if (decl?.parent?.kind === 'const') expr = decl.node.init
      }
      return expr?.type === 'ObjectExpression' ? expr.properties : []
    }
    const dynamicHint = '动态提示使用 data-tip 并提供可访问名称。'
    return {
      CallExpression(node) {
        const fn = node.callee
        const name = fn.type === 'Identifier' ? fn.name : property(fn)
        if (name === 'reportValidity')
          context.report({ node, message: '请使用 ValidatedForm 或行内校验，避免浏览器原生校验气泡。' })
        if (name === 'setAttribute' || name === 'setAttributeNS') {
          const key = node.arguments[name === 'setAttribute' ? 0 : 1]?.value?.toLowerCase?.()
          if (key === 'title') context.report({ node, message: dynamicHint })
        }
        if (!['alert', 'confirm', 'prompt'].includes(name)) return
        const base = fn.type === 'Identifier' ? fn : fn.object
        if ((fn === base || ['window', 'self', 'globalThis'].includes(base?.name)) && !binding(base))
          context.report({ node, message: '请使用应用内提示、确认框或输入弹层。' })
      },
      AssignmentExpression(node) {
        if (property(node.left) !== 'title') return
        // 歌曲和文档标题可以合法赋值，检查仅限 DOM 引用和查询。
        const target = node.left.object
        const decl = target.type === 'Identifier' ? binding(target) : undefined
        const ref = decl?.type === 'Parameter' && decl.node.parent?.parent?.name?.name === 'ref'
        const source = decl?.node.init ?? target
        if (ref || ['current', 'currentTarget'].includes(property(target)) ||
          ['querySelector', 'getElementById', 'createElement'].includes(property(source.callee ?? source)))
          context.report({ node, message: dynamicHint })
      },
      JSXOpeningElement(node) {
        const tag = node.name.name
        const attr = (name, el = node) => el.attributes.find((a) => a.name?.name === name) ??
          el.attributes.flatMap((a) => a.type === 'JSXSpreadAttribute' ? objectProps(a.argument) : [])
            .find((a) => (a.key?.name ?? a.key?.value) === name)
        const reject = (message) => context.report({ node, message })
        if (typeof tag !== 'string') return
        if (/^[a-z]/.test(tag)) {
          const style = attr('style')?.value
          if (objectProps(style?.expression ?? style).some((p) =>
            ['outline', 'outlineStyle', 'appearance', 'WebkitAppearance'].includes(p.key?.name ?? p.key?.value) &&
            /\bauto\b/.test(p.value?.value)))
            reject('请复用主题控件和键盘焦点样式。')
        }
        if (tag === 'title' || (/^[a-z]/.test(tag) && attr('title')))
          reject('请使用 data-tip 或 iconHint。iframe 用 aria-label 提供文档名称。')
        if (
          ['input', 'textarea', 'ClearTextArea', 'select', 'SpinnerField'].includes(tag) &&
          (attr('required') || attr('pattern') || attr('minLength') || tag === 'SpinnerField' ||
            ['email', 'url'].includes(attr('type')?.value?.value))
        ) {
          const form = context.sourceCode.getAncestors(node).findLast(
            (parent) => parent.type === 'JSXElement' && parent.openingElement.name.name === 'form'
          )
          if (form && !attr('noValidate', form.openingElement))
            reject('带输入约束的表单请复用 ValidatedForm，或用 noValidate 配合行内校验。')
        }
        // 展开的属性可能包含 iconHint、图库快捷键和 helpTip。动态内容及响应式标签还需检查实际渲染。
        if (tag === 'button' && !node.attributes.some((a) => a.type === 'JSXSpreadAttribute')) {
          const children = node.parent.children.filter((c) => c.type !== 'JSXText' || c.value.trim())
          const glyph = children.length === 1 && children[0].openingElement?.name.name
          if (
            ['svg', 'Icon', 'Glyph', 'ControlIcon', 'PlaybackToggleIcon'].includes(glyph) &&
            !attr('aria-label') && !attr('aria-labelledby')
          )
            reject('纯图标按钮需要无障碍名称。使用 iconHint 或 aria-label，工具提示会复用该名称。')
        }
        if (tag === 'datalist' || (tag === 'input' && attr('list')) ||
          (tag === 'select' && (attr('multiple') || attr('size'))))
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
            // 滑块和读数可共用填充值，仅接受同一辅助函数初始化的常量。
            const decl = binding(style)
            return decl?.parent?.kind === 'const' && decl.node.init?.callee?.name === 'rangeStyle'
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
    files: ['src/{core,shared}/**/*.{ts,tsx,js,mjs}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        regex: '^(?:[.]{1,2}/)+(?:main|preload|renderer|folia|services)/',
        message: '基础规则和共享契约不能依赖应用层实现，请由调用方传入数据。'
      }] }]
    }
  },
  {
    files: ['src/services/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        regex: '^(?:[.]{1,2}/)+(?:main|preload|renderer|folia)/',
        message: '服务层不直接引用窗口、预加载或界面实现，请使用共享契约。'
      }] }]
    }
  },
  {
    files: ['src/{renderer,folia}/**/*.{ts,js,mjs,jsx,tsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { lightmusic: { rules: { 'themed-controls': themedControls } } },
    rules: { 'lightmusic/themed-controls': 'error' }
  },
  {
    files: ['src/main/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'CallExpression[callee.object.name="dialog"][callee.property.name=/^show(MessageBox(Sync)?|ErrorBox)$/]',
        message: '提示与二次确认使用应用内 DecisionDialog。'
      }]
    }
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } }
]
