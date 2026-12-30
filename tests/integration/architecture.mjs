import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectArchitecture } from '../../scripts/check-architecture.mjs'

const inspect = entries => inspectArchitecture(new Map(Object.entries(entries))).errors

test('检查跨层静态导入、再导出、归一化路径、类型和延迟加载', () => {
  const errors = inspect({
    'core/rule.ts': "export * from '../services/a'",
    'renderer/page.tsx': "const a = import('../shared/../main/store')",
    'services/api.ts': "import type { Page } from '../renderer/page'",
    'shared/model.ts': "import { get, type K } from '../core/rule'",
    'preload/index.ts': "const a = require('../services/api')"
  })
  assert.equal(errors.length, 5)
  assert.ok(errors.every(s => s.includes('不允许的跨层依赖')))
})

test('共享模型与桥接契约不再豁免算法层的纯类型引用', () => {
  const files = ['model', 'bridge', 'folia', 'playbackTools', 'sceneSource', 'tray']
  for (const statement of [
    "import { type Track } from '../core/a'",
    "export type { Track } from '../core/a'",
    "type T = import('../core/a').Track"
  ]) {
    const errors = inspect(Object.fromEntries(files.map(name => [`shared/${name}.ts`, statement])))
    assert.equal(errors.length, files.length)
    assert.ok(errors.every(error => error.includes('不允许的跨层依赖')))
  }
})

test('新的共享命令和选项不反向导入核心实现类型', () => {
  const errors = inspect({
    'shared/command.ts': "type A = import('../core/queueEdits').QueueCommand",
    'shared/windowOptions.ts': "export type { Options } from '../core/mini'"
  })
  assert.equal(errors.length, 2)
  assert.ok(errors.every(s => s.includes('不允许的跨层依赖')))
})

test('区分共享契约中的纯类型和运行时依赖，忽略注释及示例文本', () => {
  assert.deepEqual(inspect({
    'shared/model.ts': "import { type A } from './a'\nexport type B = import('./a').B",
    'core/a.ts': "import '../shared/model'\nconst demo = \"require('../main/fixture')\"",
    'main/index.ts': "import { app } from 'electron'\nimport '../services/api'",
    'services/api.ts': "import { task } from './workers/task'\n// import '../main/index'"
  }), [])
})

test('识别同步循环依赖，排除类型、原始文本与异步回调', () => {
  const graph = {
    'core/index.ts': "export * from './other.js'",
    'core/other.ts': "import './data'",
    'core/data/index.ts': "import '../index'"
  }
  assert.match(inspect(graph)[0], /index\.ts → core\/other\.ts → core\/data\/index\.ts → core\/index\.ts/)
  for (const code of ["import('../index')", "import raw from '../index?raw'", "export type { A } from '../index'"]) {
    assert.deepEqual(inspect({ ...graph, 'core/data/index.ts': code }), [])
  }
})

test('检查直接和间接引入的系统能力以及有启动副作用的后台入口', () => {
  const errors = inspect({
    'renderer/ui.ts': "import '../core/mapping'\nimport 'electron/renderer'",
    'core/mapping.ts': "import('./fileInfo')",
    'core/fileInfo.ts': "import 'node:fs'",
    'shared/index.ts': "import 'path'",
    'services/analysis/model.ts': "import '../workers/scan'",
    'services/workers/scan.ts': "import 'node:worker_threads'"
  })
  assert.equal(errors.length, 4)
  assert.match(errors.join('\n'), /renderer\/ui\.ts → core\/mapping\.ts → core\/fileInfo\.ts → node:fs/)
  assert.match(errors.join('\n'), /后台任务入口/)
})

test('禁止基础控件和窗口订阅反向依赖特定页面或应用入口', () => {
  const errors = inspect({
    'renderer/src/ui/Toggle.tsx': "import type { Send } from '../App'",
    'renderer/src/lib/window.ts': "import('../features/mini/timeline')",
    'renderer/src/features/music/Page.tsx': "export type { Shared } from '../ui/../../App.tsx'",
    'renderer/src/ui/Widget.tsx': "import type { Shared } from '../lib/appContract'",
    'renderer/src/App.tsx': "import './features/music/Page'"
  })
  assert.equal(errors.length, 3)
  assert.equal(errors.filter(error => error.includes('应用入口')).length, 2)
  assert.equal(errors.filter(error => error.includes('功能页面')).length, 1)
})

test('Node 直接加载账号契约，保留受限原因和冷却时间', async () => {
  const { KugouMemberError } = await import('../../src/shared/sourceAccounts.ts')
  const reason = { code: 20028, retryAt: 1000 }
  const error = new KugouMemberError(reason)
  assert.equal(error.message, 'listRestricted')
  assert.equal(error.restriction, reason)
})

test('主进程装配、领域和音频线程保持单向依赖', () => {
  const errors = inspect({
    'main/library/sample.ts': "import type { App } from '../index'",
    'main/playback/session.ts': "import { audio } from '../ipc/audio'",
    'main/preferences/save.ts': "export * from '../ipc/application'",
    'main/windows/main.ts': "import('../index.js')",
    'renderer/src/audio/worklet/fir.js': "import '../../ui/Controls'"
  })
  assert.equal(errors.length, 5)
  assert.match(errors.join('\n'), /不能反向引用应用入口/)
  assert.match(errors.join('\n'), /不能引用消息装配层/)
  assert.match(errors.join('\n'), /音频线程/)
  assert.deepEqual(inspect({
    'main/ipc/audio.ts': "import type { PlaybackSession } from '../playback/session'",
    'renderer/src/audio/signal.js': "import './worklet/stereoTone.js'"
  }), [])
})

test('命令和媒体装配只由入口接线，领域不能通过类型或延迟加载反向取用路由', () => {
  const errors = inspect({
    'main/downloads/actions.ts': "import type { PlaybackIntent } from '../actions/requests'",
    'main/actions/router.ts': "export * from '../ipc/application'",
    'main/windows/surface.ts': "import('../assembly/media.js')",
    'main/integrations/accounts.ts': "type Commands = typeof import('../assembly/commands')"
  })
  assert.equal(errors.length, 4)
  assert.match(errors.join('\n'), /不能反向引用命令路由层/)
  assert.match(errors.join('\n'), /不能引用消息装配层/)
  assert.match(errors.join('\n'), /装配仅由应用入口加载/)
  assert.deepEqual(inspect({
    'main/index.ts': "import { assembleCommands } from './assembly/commands'",
    'main/assembly/commands.ts': "import { createCommandRouter } from '../actions/router'",
    'main/actions/router.ts': "import { createDownloadActions } from '../downloads/downloadActions'",
    'main/downloads/downloadActions.ts': "import type { PlaybackIntent } from '../playback/requestIdentity'"
  }), [])
})

test('音频服务不依赖页面或第三方音频线程模块，样式也检查循环和缺失引用', () => {
  const errors = inspect({
    'renderer/src/audio/bridge.ts': "import '../features/library/progress'",
    'renderer/src/audio/worklet/test.js': "import 'react'",
    'renderer/src/ui/input.css': "/* @import './ignore.css'; */\n@import url('./base.css');",
    'renderer/src/ui/base.css': "@import './input.css';\n@import './missing.css';"
  })
  assert.equal(errors.length, 4)
  assert.match(errors.join('\n'), /基础模块不能引用功能页面/)
  assert.match(errors.join('\n'), /外部运行时依赖/)
  assert.match(errors.join('\n'), /同步循环依赖/)
  assert.match(errors.join('\n'), /base.css:2 找不到样式依赖/)
})

test('音源不得绕回调度入口，下载、集成与音频底层不依赖装配和界面', () => {
  const errors = inspect({
    'services/sources/xx/read.ts': "import type { Track } from '../../online.js'",
    'services/sources/xx/play.ts': "import('../../media/onlineStream')",
    'main/downloads/save.ts': "export * from '../ipc/register'",
    'main/integrations/account.ts': "import '../ipc/session'",
    'renderer/src/audio/mix.ts': "import '../ui/Controls'"
  })
  assert.equal(errors.length, 5)
  assert.match(errors.join('\n'), /音源实现不能依赖/)
  assert.match(errors.join('\n'), /音频模块不能依赖/)
  assert.deepEqual(inspect({
    'services/sources/xx/read.ts': "import type { AudioList } from '../../media/meManifest'",
    'main/ipc/downloads.ts': "import '../downloads/save'",
    'renderer/src/audio/mix.ts': "import '../lib/artwork'"
  }), [])
})

test('公共目录和其他音源不能直接加载可裁剪实现，适配器也不能绕回聚合入口', () => {
  const errors = inspect({
    'services/catalogue/gallery.ts': "import { pictures } from '../sources/db/pictures'",
    'services/sources/db/browse.ts': "import type { Author } from '../hk/author'",
    'services/sources/hk/browse.ts': "import('../../providers')",
    'services/profiles/view.ts': "export * from '../sources/hk/author.js'",
    'services/catalogue/detail.ts': "import('../sources/db?raw')"
  })
  assert.equal(errors.length, 5)
  assert.equal(errors.filter(error => error.includes('可裁剪音源')).length, 4)
  assert.match(errors.join('\n'), /音源实现不能依赖/)
  assert.deepEqual(inspect({
    'services/sources/hk/index.ts': "import './author'\nimport type { SourceAdapter } from '../contract'",
    'services/catalogue/userInfo.ts': "import { requireSource } from '../sources/registry'"
  }), [])
})

test('曲库直接使用本地转换，启动生命周期不能反向注册消息', () => {
  const errors = inspect({
    'main/library/input.ts': "import { scan } from '../playback/media'",
    'main/library/tags.ts': "export * from '../playback/media.js'",
    'main/lifecycle/events.ts': "import '../ipc/application'"
  })
  assert.equal(errors.length, 3)
  assert.match(errors.join('\n'), /曲库扫描和转换/)
  assert.deepEqual(inspect({
    'main/library/input.ts': "import { scan } from '../playback/localConversion'",
    'main/index.ts': "import { setupProtocol } from './playback/media'"
  }), [])
})

test('换源、探测和缓存不能反向加载媒体协议入口', () => {
  const errors = inspect({
    'main/playback/menu.ts': "import type { Reader } from './media.js'",
    'main/playback/probe.ts': "export { open } from './media'",
    'main/playback/cache.ts': "const load = () => import('./media')"
  })
  assert.equal(errors.length, 3)
  assert.match(errors.join('\n'), /读流模块/)
  assert.deepEqual(inspect({
    'main/assembly/media.ts': "import { setupProtocol } from '../playback/media'",
    'main/playback/menu.ts': "import { playbackStream } from './playbackStream'"
  }), [])
})
