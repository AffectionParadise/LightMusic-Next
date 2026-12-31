import { typescriptLint } from './scripts/lint/typescript.mjs'
import ui from './scripts/lint/ui.config.mjs'

export default [
  ...typescriptLint().configs.recommended,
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
  ...ui,
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } }
]
