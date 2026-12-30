import { validRegularAppearance } from '../shared/regularAppearance'
import { validFoliaDisplay } from '../shared/foliaPresentation'
import { islandSettings } from '../shared/island'
import { canSaveArtwork } from '../shared/artwork'
import {homeActions,homeProtocols,remoteKeys} from '../shared/home'
import { validLyricCalibration } from '../shared/normalLyricTiming'
import { historyBatchLimit } from '../shared/playHistory'
import { mediaActions } from '../shared/playbackTools'
import { portableIds,shareLimit } from '../shared/portable'
import { cacheScopes } from '../shared/storage'
import { preferencePages } from '../shared/settingsDefaults'
import { musicCareFields, musicCareItemLimit, ruleLimit } from '../shared/localLibrary'
import { tagFields, maxArt, tagLength, validNumber } from '../shared/tags'
import { audioLevels } from '../shared/quality'
import { miniPanels } from '../shared/windowOptions'
import { z } from 'zod'
import { directCommands } from '../shared/command'
import { isReleaseLink, readReminder } from '../shared/update'
import { queueActions } from '../shared/queue'
import { linkResponses, linkStyles, motions, scenes, textures } from '../shared/appearance'
import { tempoOutcomes } from '../shared/foliaDirector'
import { validFoliaAiDailyLimit, validFoliaAiEndpoint, validFoliaAiKey, validFoliaAiModel } from '../shared/foliaAi'
export const guideImportSchema = z.union([
  z.enum(['files', 'folder']),
  z.array(z.string().min(1).max(32768)).min(1).max(20000)
])
import { categories, favoriteSorts } from '../shared/libraryCommands'
import { centerOps } from '../shared/downloadCenter'
const idLimit = 512
const id = z.string().max(idLimit)
// Electron 已复制命令。逐项校验列表（含空槽），避免再创建含 20 万个元素的数组或逐键分配错误对象。
const queueKeys = z.custom<string[]>((keys) => {
  if (!Array.isArray(keys) || keys.length > 200000) return false
  for (let i = 0; i < keys.length; i++) {
    if (typeof keys[i] !== 'string' || keys[i].length > idLimit) return false
  }
  return true
})
const favoriteKey=z.string().min(3).max(514).regex(/^[te]:/)
const aiProbe = z.strictObject({
  endpoint: z.string().max(512).refine(validFoliaAiEndpoint),
  model: z.union([z.literal(''), z.string().max(160).refine(validFoliaAiModel)]),
  provider: z.enum(['openai', 'gemini', 'anthropic']).optional(),
  apiKey: z.string().max(512).refine(validFoliaAiKey).optional()
})
const segmentRows = z.array(z.strictObject({
  startMs: z.number().int().min(0).max(604800000),
  textDigest: z.string().regex(/^[0-9a-f]{8}$/i),
  occurrence: z.number().int().min(0).max(10000),
  voice: z.enum(['lead', 'backing']),
  cuts: z.array(z.number().int().min(1).max(4096)).max(2048).refine((cuts) => cuts.every((c, i) => !i || c > cuts[i - 1])),
  source: z.enum(['manual', 'accepted-ai'])
})).max(512)
const color = z.string().regex(/^#[a-f0-9]{6}$/i)
const songPalette = z.strictObject({
  name: z.string().trim().min(1).max(80), background: color, textPrimary: color, accent: color,
  lyricHighlight: color, spectrum: color, mode: z.enum(['LIGHT', 'DARK']),
  fontStyle: z.enum(['sans', 'serif', 'mono']).optional(),
  animationIntensity: z.enum(['calm', 'normal', 'chaotic']).optional(),
  wordColors: z.array(z.strictObject({ word: z.string().min(1).max(24), color })).max(12).optional(),
  lyricsIcons: z.array(z.string().max(24)).max(6).optional()
})
const unit = z.enum([...directCommands, 'fontList', 'fontImport', 'fontSystem', 'lxRemove', 'lxToggle'])
const lxId = z.string().regex(/^[a-f0-9]{64}$/)
const lxBatchIds = z.array(lxId).min(1).max(256).refine(ids => new Set(ids).size === ids.length)
const catalogId = z.string().regex(/^[0-9a-f]{64}$/)
// 队列条目键与历史、收藏键不同。直接分派这些批次，避免无关联合分支逐键校验并产生大量错误。
export const queueEditSchema = z.object({
  type: z.literal('queueEdit'),
  action: z.enum(queueActions),
  keys: queueKeys.optional(),
  anchor: id.optional(),
  version: z.number().int().nonnegative().optional(),
  name: z.string().trim().max(48).optional()
}).strict()
export const commandSchema = z.union([
  z.strictObject({type:z.literal('graphicsAdapter')}),
  z.object({ type:z.literal('playlistSync'), action:z.literal('copy'), key:z.string().min(1).max(256),
    target:z.string().regex(/^(?:[A-Z]{2}|local)$/) }).strict(),
  z.object({ type:z.literal('playlistSync'), action:z.enum(['refresh','detach','cancel']), key:z.string().min(1).max(256) }).strict(),
  z.object({ type: z.literal('playlistFile'), action: z.literal('import') }).strict(),
  z.object({ type: z.literal('playlistFile'), action: z.literal('export'), list: id.min(1) }).strict(),
  z.object({type:z.literal('islandPosition'),action:z.enum(islandSettings)}).strict(),
  z.object({type:z.literal('musicSnapshot'),action:z.enum(['playlist','export']),name:z.string().trim().min(1).max(100),items:z.array(id.min(1)).min(1).max(200000)}).strict(),
  z.object({type:z.literal('musicChapters'),id}).strict(),
  z.object({type:z.literal('musicCare'), action:z.enum(['compare','cancel','ignored'])}).strict(),
  z.object({
    type: z.literal('musicCare'), action: z.literal('group'), by: z.enum(['artist', 'album']),
    items: z.array(id.min(1)).min(1).max(musicCareItemLimit), target: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}]+$/u).optional()
  }).strict(),
  z.object({type:z.literal('musicCare'), action:z.enum(['ignore','unignore']),items:z.array(id).min(1).max(musicCareItemLimit)}).strict(),
  z.object({type:z.literal('musicCare'),action:z.enum(['fill','restore']),items:z.array(id).min(1).max(musicCareItemLimit),fields:z.array(z.enum(musicCareFields)).min(1).max(musicCareFields.length)}).strict(),
  z.object({type:z.literal('musicImport'),action:z.literal('start'),options:z.object({
    recursive:z.boolean(),minimum:z.number().int().min(0).max(3600),audioOnly:z.boolean(),register:z.boolean(),watch:z.boolean()
  }).strict().refine(v=>!v.watch||v.register)}).strict(),
  z.object({type:z.literal('musicImport'),action:z.enum(['pause','resume','cancel','status','dismiss'])}).strict(),
  z.object({type:z.literal('librarySettings'),action:z.enum(['status','fill','stop','restore','retry','review'])}).strict(),
  z.object({type:z.literal('catalogFile'),id:catalogId,action:z.literal('choose')}).strict(),
  z.object({type:z.literal('catalogFile'),id:catalogId,file:z.string().min(1).max(2048),action:z.literal('read')}).strict(),
  z.object({type:z.literal('catalogFile'),id:catalogId,file:z.string().min(1).max(2048),action:z.enum(['preview','save','remove']),text:z.string().max(ruleLimit),version:z.string().regex(/^(?:new|[0-9a-f]{64})$/)}).strict(),
  z.object({type:z.literal('catalogDefaults'),id:catalogId}).strict(),
  z.object({type:z.literal('catalogWatch'),id:catalogId.optional(),enabled:z.boolean()}).strict(),
  z.object({type:z.literal('catalogRules'),id:catalogId,rules:z.string().max(ruleLimit)}).strict(),
  z.object({type:z.literal('catalogIgnore'),id:catalogId,restore:z.string().min(1).max(2048).optional()}).strict(),
  z.object({
    type: z.literal('settingsSession'),
    action: z.enum(['open', 'revert', 'close']),
    id: z.string().uuid()
  }).strict(),
  z.object({ type: z.literal('resetSettingsPage'), id: z.string().uuid(), page: z.enum(preferencePages) }).strict(),
  z.object({type:z.literal('foliaSync'),action:z.enum(['read','write','download','upload','downloadAll','writeMerged','restoreServer'])}).strict(),
  z.object({type:z.literal('transferPrefs'),action:z.literal('share'),theme:z.boolean()}).strict(),
  z.object({type:z.literal('transferPrefs'),action:z.literal('export'),groups:z.array(z.enum(portableIds)).min(1).max(portableIds.length)}).strict(),
  z.object({type:z.literal('transferPrefs'),action:z.literal('open')}).strict(),
  z.object({type:z.literal('transferPrefs'),action:z.literal('paste'),code:z.string().min(1).max(shareLimit)}).strict(),
  z.object({type:z.literal('transferPrefs'),action:z.literal('apply'),token:z.string().uuid(),keepSongMode:z.boolean().optional(),groups:z.array(z.enum(portableIds)).min(1).max(portableIds.length)}).strict(),
  z.object({type:z.literal('clearMemoryRecords'),kind:z.literal('source'),source:z.string().regex(/^[A-Z]{2,4}$/)}).strict(),
  z.object({type:z.literal('clearMemoryRecords'),kind:z.enum(['lyrics','playlists','mix'])}).strict(),
  z.object({ type: z.literal('clearStorage'), scope: z.enum(cacheScopes) }).strict(),
  z.object({
    type: z.literal('mixFile'),
    action: z.enum(['get', 'trash']),
    model: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4), z.literal(5)])
  }).strict(),
  z.object({
    type: z.literal('mixModels'),
    action: z.enum(['official', 'mirror', 'cancel', 'choose', 'default', 'import', 'download', 'copy'])
  }).strict(),
  z.object({ type: z.enum(['storageReport', 'openMixModels', 'openCacheFolder', 'exportDisplay', 'importDisplay']) }).strict(),
  z.object({type:z.literal('forgetSearch'),kind:z.string().max(32),term:z.string().min(1).max(200)}).strict(),
  z.object({type:z.literal('effectProfile'),mode:z.string().max(128),payload:z.string().max(32768),keywords:z.string().max(192).optional()}).strict(),
  z.object({ type: z.literal('clearBrowsing'), scope: z.enum(['all', 'navigation', 'sources', 'favorites']) }).strict(),
  z.object({type:z.literal('libraryPage'),navigation:z.object({page:id,favorite:id,section:id.optional()})}),
  z.object({type:z.literal('motto')}),
  z.object({ type: z.literal('saveImage'), src: z.string().refine(canSaveArtwork) }).strict(),
  z.object({type:z.literal('catalogRoots'),action:z.enum(['add','scan','remove']),id:catalogId.optional()}).strict(),
  z.object({type:z.literal('home'),action:z.enum(homeActions),protocol:z.enum(homeProtocols).optional(),username:z.string().max(128).optional(),value:z.string().max(240).optional(),page:z.number().int().min(0).max(100000).optional(),key:z.enum(remoteKeys).optional(),address:z.string().max(2048).optional(),token:z.string().max(512).optional(),save:z.boolean().optional()}),
  z.object({ type: z.literal('fmRecord'), id: z.string().regex(/^(?:fm_[1-9]\d{0,12})?$/) }),
  z.object({type:z.literal('podcast'),action:z.enum(['add','open','remove','get','cancel','cleanup']),id:z.string().max(2048)}),
 z.object({type:z.literal('captionCorrection'),revision:z.number().int(),index:z.number().int().nonnegative(),secondary:z.boolean(),start:z.number().min(0).max(604800),end:z.number().min(0).max(604800),text:z.string().trim().min(1).max(2048)}),
 z.strictObject({type:z.literal('styleDirector'),session:z.number().int().nonnegative(),action:z.enum(['activate','draw','detect','apply'])}),
 z.strictObject({type:z.literal('styleEstimate'),session:z.number().int().nonnegative(),job:z.number().int().positive(),
   result:z.enum(tempoOutcomes),bpm:z.number().min(30).max(360).optional(),confidence:z.number().min(0).max(1).optional()
 }).refine(c => c.result === 'estimate' ? c.bpm !== undefined && c.confidence !== undefined : c.bpm === undefined && c.confidence === undefined),
 z.object({type:z.literal('measurement'),session:z.number().int(),lufs:z.number().min(-100).max(30),peak:z.number().min(-100).max(30),wave:z.array(z.number().min(0).max(100)).length(240),bpm:z.number().int().min(30).max(300).optional(),musicalKey:z.string().regex(/^[A-G][#b]?m?$/).optional()}),
 z.object({type:z.literal('albumMeasurement'),session:z.number().int(),lufs:z.number().min(-100).max(30),peak:z.number().min(-100).max(30),members:z.array(id).min(2).max(100)}),
  z.object({
    type: z.literal('playbackTools'),
    session: z.number().int(),
    action: z.enum(mediaActions),
    sleep: z.object({
      sleepSource: z.enum(['panel', 'command']).optional(),
      id: z.number().int().nonnegative().optional(),
      quitAfter: z.boolean().optional(),
      exitLoop: z.boolean().optional(),
      latest: z.number().int().positive().optional(),
      fadeSeconds: z.union([z.literal(0), z.literal(15), z.literal(30)]).optional()
    }).strict().optional(),
    value: z.number().finite().optional(),
    label: z.string().max(160).optional()
  }),
  z.object({ type: unit }),
  z
    .object({
      type: z.literal('switchSource'),
      session: z.number().int().nonnegative(),
      token: z.string().min(1).max(64),
      quality: z.literal(audioLevels).optional(),
      id: id.min(1)
    })
    .strict(),
  z
    .object({
      type: z.enum(['lxSelect', 'lxDelete', 'lxVerify', 'fontDelete']),
      id: lxId
    })
    .strict(),
  z.object({ type: z.literal('lxCancel'), token: z.string().uuid().optional() }).strict(),
  z.object({ type: z.literal('lxBatchVerify'), ids: lxBatchIds, token: z.string().uuid() }).strict(),
  z.object({ type: z.literal('lxBatchExport'), ids: lxBatchIds }).strict(),
  z.object({ type: z.literal('lxBatchDelete'), ids: lxBatchIds, active: lxId.nullable() }).strict(),
  z.object({
    type: z.literal('lxSearch'), id: z.string().regex(/^[a-f0-9]{64}$/),
    query: z.string().trim().min(1).max(120), token: z.string().uuid()
  }).strict(),
  z.object({ type: z.literal('lxSearchCancel'), token: z.string().uuid() }).strict(),
  z.object({ type: z.literal('lxPlay'), token: z.string().uuid(), key: z.string().regex(/^lx-[a-f0-9]{64}$/) }).strict(),
  z
    .object({
      type: z.literal('lxImportUrl'),
      url: z.string().trim().min(1).max(8192),
      feedback: z.boolean().optional(),
      activate: z.boolean().optional()
    })
    .strict(),
  z
    .object({
      type: z.literal('lxImport'),
      feedback: z.boolean().optional(),
      activate: z.boolean().optional()
    })
    .strict(),
  z
    .object({
      type: z.literal('lxExport'),
      feedback: z.boolean().optional(),
      id: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional()
    })
    .strict(),
  z
    .object({
      type: z.literal('closeChoice'),
      action: z.enum(['hide', 'mini', 'exit']),
      remember: z.boolean()
    })
    .strict(),
  z.object({
    type: z.literal('searchWebsite'),
    source: z.enum(['HK', 'YY']),
    term: z.string().trim().min(1).max(200)
  }).strict(),
  z.strictObject({
    type: z.literal('updateAction'),
    action: z.enum(['cancel', 'clearCache', 'history', 'closeHistory'])
  }),
  z.strictObject({
    type: z.literal('updateLink'),
    url: z.string().max(512).refine(isReleaseLink)
  }),
  z.object({
    type: z.literal('aboutLink'),
    target: z.enum(['project', 'issues', 'java', 'license', 'notices', 'guide'])
  }),
  z.object({ type: z.literal('mainClickThrough'), enabled: z.boolean() }).strict(),
  z.object({ type: z.literal('miniMenu'), panel: z.enum(miniPanels).nullable() }),
  z.strictObject({
    type: z.literal('trackCredit'),
    session: z.number().int().nonnegative(),
    id: id.min(1),
    entry: id.min(1).optional(),
    slot: z.number().int().min(-1).max(29)
  }),
  z.object({
    type: z.literal('miniAction'),
    action: z.enum(['info', 'comments', 'sheets', 'mv', 'style', 'style:current', 'download', 'quit', 'sleepTimer', 'movie'])
  }),
  z.object({ type: z.enum(['files', 'folder', 'checkFiles']), list: id.optional() }),
  z.object({ type: z.literal('refreshTracks'), items: z.array(id).min(1).max(20000) }),
  z.object({
    type: z.literal('listEdit'),
    id,
    snapshot: z.array(id).max(200000),
    action: z.enum(['clear', 'reverse', 'dedupe', 'remove', 'move', 'sort']),
    source: z.string().min(1).max(64).optional(),
    positions: z.array(z.number().int().nonnegative()).max(200000).optional(),
    target: z.number().int().nonnegative().optional()
  }),
  z.object({
    type:z.literal('downloadCenter'),operation:z.enum(centerOps),
    jobIds:z.array(id.min(1)).min(1).max(10000).optional(),target:id.min(1).optional(),
    at:z.number().int().positive().max(8640000000000000).optional()
  }).strict().refine(c=>
    (!!c.jobIds||['pause','resume','verify','duplicates','offline','export','import','report','undo','storage'].includes(c.operation))&&
    (c.operation!=='schedule'||!!c.at)&&(!['move','addTo'].includes(c.operation)||!!c.target)),
  z.strictObject({ type: z.literal('playDirectory'), key: z.string().min(1).max(1024) }),
  z.object({
    type: z.literal('downloadDirectory'),
    destination: z.enum(['root', 'subfolder']),
    key: z.string().min(1).max(1024).optional(),
    ids: z.array(id.min(1)).min(1).max(200000).optional(),
    name: z.string().trim().min(1).max(160).optional()
  }).strict().refine(c => c.key ? !c.ids && !c.name : !!c.ids && !!c.name),
  z.object({
    type:z.literal('queueDownloads'),ids:z.array(id.min(1)).min(1).max(10000),
    name:z.string().max(160).optional(), lyrics:z.boolean().optional(), preview:z.boolean().optional(),
    at:z.number().int().positive().max(8640000000000000).optional()
  }).strict(),
  z
    .object({
      type: z.literal('manageJobs'),
      action: z.enum(['cancel', 'remove', 'retry']),
      jobIds: z.array(id.min(1)).min(1).max(10000).optional()
    })
    .strict()
    .refine((c) => c.action !== 'remove' || !!c.jobIds),
  z.object({
    type: z.literal('picture'),
    key: z.enum(scenes),
    name: z.string().trim().min(1).max(40).optional(),
    value: z
      .object({
        image: z
          .string()
          .regex(/^[a-f0-9-]{36}\.png$/)
          .optional(),
        source: z.enum(['theme', 'solid', 'cover', 'gradient', 'custom']),
        blur: z.number().min(0).max(100),
        shade: z.number().min(0).max(95),
        hue: z.number().min(0).max(360),
        motion: z.enum(motions),
        texture: z.enum(textures).optional(),
        color: color.optional(),
        adaptive: z.boolean().optional(),
        contrast: z.number().min(-100).max(100).optional(),
        temperature: z.number().min(-100).max(100).optional(),
        vignette: z.number().min(0).max(100).optional(),
        grain: z.number().min(0).max(20).optional(),
        zoom: z.number().min(100).max(150).optional(),
        speed: z.number().min(10).max(200).optional(),
        strength: z.number().min(0).max(100).optional(),
        spectrumLink: z.boolean().optional(),
        linkStyle: z.enum(linkStyles).optional(),
        linkResponse: z.enum(linkResponses).optional(),
        linkAmount: z.number().min(0).max(100).optional(),
        fade: z.number().min(0).max(2000).optional(),
        fps: z.number().min(10).max(60).optional(),
        brightness: z.number().min(0).max(200),
        saturation: z.number().min(0).max(200)
      })
      .optional()
  }),
  z.object({
    type:z.literal('localDisplay'), id, modified:z.number(), revision:z.string().uuid().optional(),
    fields:z.object({
      title:z.string().max(512).refine(v=>!v.includes('\0')).optional(),
      artist:z.string().max(512).refine(v=>!v.includes('\0')).optional(),
      album:z.string().max(512).refine(v=>!v.includes('\0')).optional(),
      cover:z.string().max(Math.ceil(maxArt/3)*4+24)
        .refine(v=>!v || /^data:image\/(jpeg|png);base64,[a-z0-9+/]+=*$/i.test(v)).optional()
    }).strict()
  }).strict(),
  z.object({
    type: z.literal('tags'),
    ids: z.array(id).min(1).max(5000),
    patch: z
      .object({
        ...Object.fromEntries(
          tagFields.map(([key]) => [
            key,
            z
              .string()
              .max(tagLength(key))
              .refine((v) => !v.includes('\0') && validNumber(key, v))
              .optional()
          ])
        ),
        cover: z
          .string()
          .max(Math.ceil(maxArt / 3) * 4 + 24)
          .refine((v) => !v || /^data:image\/(jpeg|png);base64,[a-z0-9+/]+=*$/i.test(v))
          .optional()
      })
      .strict()
  }),
  // 旧主题标识是外形类似 UUID 的哈希，没有 UUID 版本位。
  z.object({
    type: z.literal('deleteTheme'),
    id: z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  }).strict(),
  z.object({
    type: z.literal('copyTheme'),
    id,
    name: z.string().trim().min(1).max(80),
    accent: color,
    background: color,
    textPrimary: color,
    lyricHighlight: color,
    spectrum: color,
    image: z.boolean(),
    mode: z.enum(['LIGHT', 'DARK', 'AUTO'])
  }),
  z.object({
    type: z.literal('saveSongTheme'),
    pair: z.strictObject({ light: songPalette, dark: songPalette }).optional(),
    session: z.number().int().nonnegative().optional(),
    track: id,
    apply: z.boolean().optional(),
    theme: z.object({
      name: z.string().trim().min(1).max(80),
      background: color,
      textPrimary: color,
      accent: color,
      lyricHighlight: color,
      spectrum: color,
      mode: z.enum(['LIGHT', 'DARK', 'AUTO'])
    }).strict()
  }).strict(),
  z.object({
    type: z.literal('foliaAiConfigure'),
    endpoint: z.string().max(512).refine(validFoliaAiEndpoint),
    model: z.string().max(160).refine(validFoliaAiModel),
    enabled: z.boolean(),
    provider: z.enum(['openai', 'gemini', 'anthropic']).optional(),
    autoSegmentation: z.boolean().optional(),
    autoTheme: z.boolean().optional(),
    dailyLimit: z.number().int().min(0).max(1000).refine(validFoliaAiDailyLimit).optional(),
    apiKey: z.string().max(512).refine(validFoliaAiKey).optional()
  }).strict(),
  z.object({ type: z.literal('foliaAiStatus') }).strict(),
  z.strictObject({ type: z.enum(['foliaAiTest', 'foliaAiModels']), jobId: z.string().min(1).max(96).optional(), probe: aiProbe.optional() }),
  z.strictObject({ type: z.literal('foliaAiClearKey') }),
  z.strictObject({ type: z.literal('foliaProject'), track: id, session: z.number().int().nonnegative(), draft: z.string().max(524288).optional() }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('read') }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['scan', 'find', 'online']), keyword: z.string().max(256) }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['cancel', 'clear']) }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.enum(['select','onlineSelect']), key: z.uuid() }),
  z.strictObject({ type: z.literal('offlineLyrics'), action: z.literal('archive'), scope: z.enum(['local', 'queue']) }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('write'), document: z.string().min(1).max(2097152) }),
  z.strictObject({ type: z.literal('foliaEdit'), action: z.literal('preview'), document: z.string().min(1).max(2097152), track: id, session: z.number().int().nonnegative() }),
  z.strictObject({ type: z.literal('saveLyricSegments'), track: id, session: z.number().int().nonnegative(), rows: segmentRows }),
  z.object({ type: z.literal('foliaAiCancel'), jobId: z.string().min(1).max(96) }).strict(),
  z.object({
    type: z.literal('foliaAiGenerate'),
    session: z.number().int().nonnegative(),
    auto: z.boolean().optional(),
    task: z.enum(['segmentation', 'theme']),
    track: id,
    jobId: z.string().min(1).max(96).optional()
  }).strict(),
  z.object({
    type: z.literal('settings'),
    patch: z.object({
      updateChannel: z.enum(['stable', 'preview']).optional(),
      hotSearchColumns: z.union([z.literal(2), z.literal(3)]).optional(),
      regularLook: z.custom(validRegularAppearance).optional(),
      normalLyricOffsets: z.custom(validLyricCalibration).optional(),
      foliaDisplay: z.custom(validFoliaDisplay).optional(),
      lyricReadingFirst: z.boolean().optional(),
      lyricHideOriginal: z.boolean().optional(),
      updateReminder: z.string().max(64).refine(value => !value || !!readReminder(value)).optional(),
      songThemes: z.record(z.string().min(1).max(520),z.string().max(96)).refine(v=>Object.keys(v).length<=256).optional(),
      lyricSegments: z.record(z.string().min(1).max(520), segmentRows).refine(v => Object.keys(v).length <= 256).optional(),
      commandKeys: z.record(z.string().max(64), z.strictObject({
        key: z.string().max(48), global: z.boolean().optional()
      })).optional()
    }).catchall(z.union([z.number(), z.boolean(), z.string().max(255), z.array(z.number()).min(1).max(257)]))
  }),
  z.object({type:z.literal('history'),action:z.enum(['undo','hide','delete','forget','clearRecent','finish','reset','dismiss','csv','json','playlist','privacy','check']),keys:z.array(z.string().min(1).max(520)).max(historyBatchLimit).optional(),title:z.string().trim().min(1).max(100).optional(),enabled:z.boolean().optional()}).strict(),
  z.object({ type: z.literal('favorite'), key: id, value:z.boolean().optional() }).strict(),
  z.object({type:z.literal('favoriteUndo'),id:z.number().int().positive(),hold:z.boolean().optional()}).strict(),
  z.object({type:z.literal('favoritePin'),key:favoriteKey,value:z.boolean()}).strict(),
  z.object({type:z.literal('favoriteSort'),kind:z.enum(categories),sort:z.enum(favoriteSorts)}).strict(),
  z.object({type:z.literal('favoriteRemove'),keys:z.array(favoriteKey).min(1).max(200000)}).strict(),
  z.object({type:z.literal('favoriteOrder'),items:z.array(id).max(200000),snapshot:z.array(id).max(200000)}).strict(),
  z.object({type:z.literal('favoriteCopy'),items:z.array(id).min(1).max(200000),target:id.optional(),name:z.string().trim().min(1).max(100).optional()}).strict().refine(c=>!!c.target!==!!c.name),
  z.object({type:z.literal('favoriteReplay')}).strict(),
  z.object({ type: z.literal('create'), name: z.string().max(200), fromQueue: z.boolean().optional(), pending:z.boolean().optional() }),
  queueEditSchema,
  z.object({
    type: z.enum([
      'delete',
      'rename',
      'select',
      'reveal',
      'download',
      'downloadAlternative',
      'playMv',
      'downloadMv',
      'downloadLyric',
      'sourcePage',
      'relinkDownload',
      'showDownload',
      'playDownload',
      'cancel',
      'retry',
      'convert',
      'archiveTheme',
      'starTheme',
      'starStyle',
      'clearSection',
      'rememberSource',
      'wallpaper',
      'saveEffect',
      'dropEffect',
      'subtitle'
    ]),
    id,
    name: z.string().max(200).optional()
  }),
  z.object({
    type: z.enum(['play', 'append', 'insert', 'unqueue', 'remove', 'recycle', 'like', 'addTo', 'jot', 'reorder']),
    ids: z.array(id).max(200000),
    list: id.optional(),
    index: z.number().int().min(0).optional(),
    doubleClick: z.boolean().optional(),
    value: z.boolean().optional(),
    position:z.number().finite().min(0).max(604800).optional(),
    origin:z.string().max(180).optional(),
    session: z.number().int().optional()
  }),
  z
    .object({
      type: z.literal('saveReadings'),
      track: id,
      mode: z.enum(['auto', 'japanese', 'provided']),
      corrections: z.string().max(4096),
      dictionary: z.string().max(4096)
    })
    .strict(),
  z.object({ type: z.literal('exportReadings'), dictionary: z.string().min(1).max(4096) }).strict(),
  z.object({
    type: z.literal('lyricGraphic'),
    session: z.number().int(),
    revision: z.number().int().positive()
  }),
  z.object({ type: z.literal('lyricText'), session: z.number().int() }),
  z.strictObject({
    type: z.literal('placeLyric'),
    session: z.number().int().nonnegative(),
    revision: z.number().int().positive(),
    index: z.number().int().nonnegative().max(49999),
    ms: z.number().int().nonnegative().max(5999999999)
  }),
  z.object({ type: z.literal('uiZoom'), direction: z.union([z.literal(-1), z.literal(0), z.literal(1)]) }),
  z.strictObject({
    type: z.literal('volumeStep'),
    direction: z.union([z.literal(-1), z.literal(1)]),
    miniWheel: z.literal(true).optional()
  }),
  z.object({ type: z.literal('videoPip'), action: z.literal('prepare'), id: z.string().uuid(),
    session: z.number().int().nonnegative(), aspect: z.number().positive().finite() }).strict(),
  z.object({ type: z.literal('videoPip'), action: z.enum(['show', 'dismiss']), session: z.number().int().nonnegative() }).strict(),
  z.object({ type: z.literal('videoPip'), action: z.literal('format'), session: z.number().int().nonnegative(),
    aspect: z.number().positive().finite() }).strict(),
  z.strictObject({ type: z.literal('pipewireProbe'), session: z.number().int().nonnegative() }),
  z.object({ type: z.literal('seek'), time: z.number(), session: z.number().int() })
])
