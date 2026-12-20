// LightMusic controls and dedicated action glyphs. Masks inherit the theme and state.
import type { CSSProperties, ReactNode } from 'react'
import favorite from '../../../../resources/icon/action/favorite.svg?inline'
import favorited from '../../../../resources/icon/action/favorited.svg?inline'
import search from '../../../../resources/icon/action/search.svg?inline'
import desktop from '../../../../resources/icon/lyrics/desktop.svg?inline'
import translate from '../../../../resources/icon/lyrics/translate.svg?inline'
import style from '../../../../resources/icon/lyrics/style.svg?inline'
import local from '../../../../resources/icon/nav/local.svg?inline'
import history from '../../../../resources/icon/nav/history.svg?inline'
import downloads from '../../../../resources/icon/nav/downloads.svg?inline'
import hall from '../../../../resources/icon/nav/hall.svg?inline'
import hideDetails from '../../../../resources/icon/window/hideDetails.svg?inline'
import menu from '../../../../resources/icon/window/menu.svg?inline'
import close from '../../../../resources/icon/window/close.svg?inline'
import mini from '../../../../resources/icon/window/mini.svg?inline'
import minimize from '../../../../resources/icon/window/minimize.svg?inline'
import maximize from '../../../../resources/icon/window/maximize.svg?inline'
import palette from '../../../../resources/icon/theme/palette.svg?inline'
import repeat from '../../../../resources/icon/mode/repeat.svg?inline'
import repeatOne from '../../../../resources/icon/mode/repeatOne.svg?inline'
import sequence from '../../../../resources/icon/mode/sequence.svg?inline'
import shuffle from '../../../../resources/icon/mode/shuffle.svg?inline'
import stopAfter from '../../../../resources/icon/mode/stopAfter.svg?inline'
import next from '../../../../resources/icon/player/next.svg?inline'
import previous from '../../../../resources/icon/player/previous.svg?inline'
import play from '../../../../resources/icon/player/play.svg?inline'
import pause from '../../../../resources/icon/player/pause.svg?inline'
import playSolid from '../../../../resources/icon/player/playSolid.svg?inline'
import pauseSolid from '../../../../resources/icon/player/pauseSolid.svg?inline'
import volume from '../../../../resources/icon/player/volume.svg?inline'
import mute from '../../../../resources/icon/player/mute.svg?inline'
import more from '../../../../resources/icon/player/more.svg?inline'
import queue from '../../../../resources/icon/player/queue.svg?inline'
import effects from '../../../../resources/icon/player/effects.svg?inline'
import playAll from '../../../../resources/icon/player/playAll.svg?inline'
import add from '../../../../resources/icon/action/add.svg?inline'
import clear from '../../../../resources/icon/action/clear.svg?inline'
import comment from '../../../../resources/icon/action/comment.svg?inline'
import deduplicate from '../../../../resources/icon/action/deduplicate.svg?inline'
import download from '../../../../resources/icon/action/download.svg?inline'
import edit from '../../../../resources/icon/action/edit.svg?inline'
import external from '../../../../resources/icon/action/external.svg?inline'
import file from '../../../../resources/icon/action/file.svg?inline'
import findTrack from '../../../../resources/icon/action/findTrack.svg?inline'
import folder from '../../../../resources/icon/action/folder.svg?inline'
import locateFile from '../../../../resources/icon/action/locateFile.svg?inline'
import open from '../../../../resources/icon/action/open.svg?inline'
import remove from '../../../../resources/icon/action/remove.svg?inline'
import reverse from '../../../../resources/icon/action/reverse.svg?inline'
import sort from '../../../../resources/icon/action/sort.svg?inline'
import settings from '../../../../resources/icon/app/settings.svg?inline'
import help from '../../../../resources/icon/app/help.svg?inline'
import create from '../../../../resources/icon/collection/create.svg?inline'
import collectionFolder from '../../../../resources/icon/collection/folder.svg?inline'
import romaji from '../../../../resources/icon/lyrics/romaji.svg?inline'
import furigana from '../../../../resources/icon/lyrics/furigana.svg?inline'
import traditional from '../../../../resources/icon/lyrics/traditional.svg?inline'
import append from '../../../../resources/icon/player/append.svg?inline'
import playNext from '../../../../resources/icon/player/playNext.svg?inline'
import speed from '../../../../resources/icon/player/speed.svg?inline'
import expandCover from '../../../../resources/icon/player/expandCover.svg?inline'
import spectrum from '../../../../resources/icon/player/spectrum.svg?inline'
import musicIsland from './musicIsland.svg?inline'
import back from '../../../../resources/icon/page/back.svg?inline'
import pageNext from '../../../../resources/icon/page/next.svg?inline'
import pagePrevious from '../../../../resources/icon/page/previous.svg?inline'
import down from '../../../../resources/icon/form/down.svg?inline'
import apply from '../../../../resources/icon/action/apply.svg?inline'
import clearSelection from '../../../../resources/icon/action/clearSelection.svg?inline'
import refresh from '../../../../resources/icon/action/refresh.svg?inline'
import track from '../../../../resources/icon/media/track.svg?inline'
import fontSmaller from '../../../../resources/icon/view/fontSmaller.svg?inline'
import fontLarger from '../../../../resources/icon/view/fontLarger.svg?inline'
import lock from '../../../../resources/icon/window/lock.svg?inline'
import pin from '../../../../resources/icon/window/pin.svg?inline'
import unpin from '../../../../resources/icon/window/unpin.svg?inline'

import unlock from '../../../../resources/icon/action/unlock.svg?inline'
import recenter from '../../../../resources/icon/action/recenter.svg?inline'
import wordHighlight from '../../../../resources/icon/action/wordHighlight.svg?inline'
import simulatedWords from '../../../../resources/icon/action/simulatedWords.svg?inline'
import sheetMusic from '../../../../resources/icon/action/sheetMusic.svg?inline'
import sourceSwitch from '../../../../resources/icon/action/sourceSwitch.svg?inline'
import songInfo from '../../../../resources/icon/action/songInfo.svg?inline'
import videoInfo from '../../../../resources/icon/action/videoInfo.svg?inline'
import videoSearch from '../../../../resources/icon/action/videoSearch.svg?inline'
import relatedVideos from '../../../../resources/icon/action/relatedVideos.svg?inline'
import videoParts from '../../../../resources/icon/action/videoParts.svg?inline'
import related from '../../../../resources/icon/action/related.svg?inline'
import playlistAdd from '../../../../resources/icon/action/playlistAdd.svg?inline'
import lyricFile from '../../../../resources/icon/action/lyricFile.svg?inline'
import lyricOpen from '../../../../resources/icon/action/lyricOpen.svg?inline'
import lyricDownload from '../../../../resources/icon/action/lyricDownload.svg?inline'
import seekLine from '../../../../resources/icon/action/seekLine.svg?inline'
import videoFolder from '../../../../resources/icon/action/videoFolder.svg?inline'
import locatePlaying from '../../../../resources/icon/action/locatePlaying.svg?inline'
import undoOrder from '../../../../resources/icon/action/undoOrder.svg?inline'
import editTheme from '../../../../resources/icon/action/editTheme.svg?inline'

import homeLibrary from '../../../../resources/icon/action/homeLibrary.svg?inline'
import podcast from '../../../../resources/icon/action/podcast.svg?inline'
import playbackTools from '../../../../resources/icon/action/playbackTools.svg?inline'
import speedPitch from '../../../../resources/icon/action/speedPitch.svg?inline'
import stopPlayback from '../../../../resources/icon/action/stopPlayback.svg?inline'
import endAfterTrack from '../../../../resources/icon/action/endAfterTrack.svg?inline'
import playList from '../../../../resources/icon/action/playList.svg?inline'
import newPlaylist from '../../../../resources/icon/action/newPlaylist.svg?inline'
import addToPlaylist from '../../../../resources/icon/action/addToPlaylist.svg?inline'
import listRemove from '../../../../resources/icon/action/listRemove.svg?inline'
import checkFiles from '../../../../resources/icon/action/checkFiles.svg?inline'
import addFolder from '../../../../resources/icon/action/addFolder.svg?inline'
import playVideo from '../../../../resources/icon/action/playVideo.svg?inline'
import downloadVideo from '../../../../resources/icon/action/downloadVideo.svg?inline'
import lyricsOptions from '../../../../resources/icon/action/lyricsOptions.svg?inline'
import lyricTiming from '../../../../resources/icon/action/lyricTiming.svg?inline'
import expandQueue from '../../../../resources/icon/action/expandQueue.svg?inline'
import restoreWindow from '../../../../resources/icon/action/restoreWindow.svg?inline'
import mainWindow from '../../../../resources/icon/action/mainWindow.svg?inline'
import edgeHide from '../../../../resources/icon/action/edgeHide.svg?inline'
import exitPip from '../../../../resources/icon/action/exitPip.svg?inline'
import updateApp from '../../../../resources/icon/action/updateApp.svg?inline'
import chapters from '../../../../resources/icon/action/chapters.svg?inline'
import similarTracks from '../../../../resources/icon/action/similarTracks.svg?inline'
import playlistFolder from '../../../../resources/icon/action/playlistFolder.svg?inline'
import downloadAgain from '../../../../resources/icon/action/downloadAgain.svg?inline'
import eqGraphic from '../../../../resources/icon/action/eqGraphic.svg?inline'
import eqParametric from '../../../../resources/icon/action/eqParametric.svg?inline'
import spatial from '../../../../resources/icon/action/spatial.svg?inline'
import dynamics from '../../../../resources/icon/action/dynamics.svg?inline'
import fxPreset from '../../../../resources/icon/action/fxPreset.svg?inline'

import sleep from '../../../../resources/icon/action/sleep.svg?inline'
import selectAll from '../../../../resources/icon/action/selectAll.svg?inline'
import invertSelection from '../../../../resources/icon/action/invertSelection.svg?inline'
import sortAscending from '../../../../resources/icon/action/sortAscending.svg?inline'
import saveQueue from '../../../../resources/icon/action/saveQueue.svg?inline'
import editTags from '../../../../resources/icon/action/editTags.svg?inline'
import reloadTags from '../../../../resources/icon/action/reloadTags.svg?inline'
import downloadSource from '../../../../resources/icon/action/downloadSource.svg?inline'
import matchRecording from '../../../../resources/icon/action/matchRecording.svg?inline'
import coverView from '../../../../resources/icon/action/coverView.svg?inline'
import lyricsView from '../../../../resources/icon/action/lyricsView.svg?inline'
import immersiveArt from '../../../../resources/icon/action/immersiveArt.svg?inline'
import playPause from '../../../../resources/icon/action/playPause.svg?inline'
import playerPicker from '../../../../resources/icon/action/playerPicker.svg?inline'
import lyricMatch from '../../../../resources/icon/action/lyricMatch.svg?inline'
import nextDisplay from '../../../../resources/icon/action/nextDisplay.svg?inline'
import soundScenes from '../../../../resources/icon/action/soundScenes.svg?inline'
import acousticFit from '../../../../resources/icon/action/acousticFit.svg?inline'
import viperFx from '../../../../resources/icon/action/viperFx.svg?inline'
import practiceLoop from '../../../../resources/icon/action/practiceLoop.svg?inline'
import cueSeek from '../../../../resources/icon/action/cueSeek.svg?inline'
import voiceTurns from '../../../../resources/icon/action/voiceTurns.svg?inline'
import transcribe from '../../../../resources/icon/action/transcribe.svg?inline'
import splitStems from '../../../../resources/icon/action/splitStems.svg?inline'
import bassScene from '../../../../resources/icon/action/bassScene.svg?inline'
import cinemaScene from '../../../../resources/icon/action/cinemaScene.svg?inline'
import liveScene from '../../../../resources/icon/action/liveScene.svg?inline'
import hifiScene from '../../../../resources/icon/action/hifiScene.svg?inline'
import chinaScene from '../../../../resources/icon/action/chinaScene.svg?inline'
import warmScene from '../../../../resources/icon/action/warmScene.svg?inline'
import echoTaps from '../../../../resources/icon/action/echoTaps.svg?inline'
import frequencyRange from '../../../../resources/icon/action/frequencyRange.svg?inline'
import relatedItems from '../../../../resources/icon/action/relatedItems.svg?inline'

import stereoSpeakers from '../../../../resources/icon/action/stereoSpeakers.svg?inline'
import qualityCheck from '../../../../resources/icon/action/qualityCheck.svg?inline'

import commandPalette from '../../../../resources/icon/action/commandPalette.svg?inline'
import skipAhead from '../../../../resources/icon/action/skipAhead.svg?inline'
import skipBack from '../../../../resources/icon/action/skipBack.svg?inline'

import volumeUp from '../../../../resources/icon/action/volumeUp.svg?inline'
import volumeDown from '../../../../resources/icon/action/volumeDown.svg?inline'
import fullscreen from '../../../../resources/icon/action/fullscreen.svg?inline'
import backupLibrary from '../../../../resources/icon/action/backupLibrary.svg?inline'
import albumAnalysisRemove from '../../../../resources/icon/action/albumAnalysisRemove.svg?inline'
import analysisRemove from '../../../../resources/icon/action/analysisRemove.svg?inline'
import analyzeTrack from '../../../../resources/icon/action/analyzeTrack.svg?inline'
import applyPreset from '../../../../resources/icon/action/applyPreset.svg?inline'
import clearInput from '../../../../resources/icon/action/clearInput.svg?inline'
import clearSample from '../../../../resources/icon/action/clearSample.svg?inline'
import ddcCancel from '../../../../resources/icon/action/ddcCancel.svg?inline'
import ddcDownload from '../../../../resources/icon/action/ddcDownload.svg?inline'
import ddcImport from '../../../../resources/icon/action/ddcImport.svg?inline'
import ddcRemove from '../../../../resources/icon/action/ddcRemove.svg?inline'
import ddcReset from '../../../../resources/icon/action/ddcReset.svg?inline'
import dictionaryRead from '../../../../resources/icon/action/dictionaryRead.svg?inline'
import dictionarySave from '../../../../resources/icon/action/dictionarySave.svg?inline'
import dictionaryWrite from '../../../../resources/icon/action/dictionaryWrite.svg?inline'
import eqZero from '../../../../resources/icon/action/eqZero.svg?inline'
import exportFx from '../../../../resources/icon/action/exportFx.svg?inline'
import focusIsland from '../../../../resources/icon/action/focusIsland.svg?inline'
import gpuCancel from '../../../../resources/icon/action/gpuCancel.svg?inline'
import gpuCheck from '../../../../resources/icon/action/gpuCheck.svg?inline'
import gpuReset from '../../../../resources/icon/action/gpuReset.svg?inline'
import homeDownload from '../../../../resources/icon/action/homeDownload.svg?inline'
import importUndo from '../../../../resources/icon/action/importUndo.svg?inline'
import leaveIslandFocus from '../../../../resources/icon/action/leaveIslandFocus.svg?inline'
import libraryAll from '../../../../resources/icon/action/libraryAll.svg?inline'
import lxBackup from '../../../../resources/icon/action/lxBackup.svg?inline'
import lxExport from '../../../../resources/icon/action/lxExport.svg?inline'
import lxRemove from '../../../../resources/icon/action/lxRemove.svg?inline'
import memoryClear from '../../../../resources/icon/action/memoryClear.svg?inline'
import miniReset from '../../../../resources/icon/action/miniReset.svg?inline'
import pauseSlides from '../../../../resources/icon/action/pauseSlides.svg?inline'
import presetDelete from '../../../../resources/icon/action/presetDelete.svg?inline'
import presetSave from '../../../../resources/icon/action/presetSave.svg?inline'
import proxyApply from '../../../../resources/icon/action/proxyApply.svg?inline'
import removeCorrection from '../../../../resources/icon/action/removeCorrection.svg?inline'
import replayStory from '../../../../resources/icon/action/replayStory.svg?inline'
import reportPoster from '../../../../resources/icon/action/reportPoster.svg?inline'
import resetKey from '../../../../resources/icon/action/resetKey.svg?inline'
import resetKeys from '../../../../resources/icon/action/resetKeys.svg?inline'
import resetScene from '../../../../resources/icon/action/resetScene.svg?inline'
import resetTint from '../../../../resources/icon/action/resetTint.svg?inline'
import resumeSlides from '../../../../resources/icon/action/resumeSlides.svg?inline'
import sampleDelete from '../../../../resources/icon/action/sampleDelete.svg?inline'
import sampleImport from '../../../../resources/icon/action/sampleImport.svg?inline'
import startCompare from '../../../../resources/icon/action/startCompare.svg?inline'
import stopCompare from '../../../../resources/icon/action/stopCompare.svg?inline'
import submenuMore from '../../../../resources/icon/action/submenuMore.svg?inline'
import syncExport from '../../../../resources/icon/action/syncExport.svg?inline'
import unbindKey from '../../../../resources/icon/action/unbindKey.svg?inline'
import wallpaperAdd from '../../../../resources/icon/action/wallpaperAdd.svg?inline'
import wallpaperDelete from '../../../../resources/icon/action/wallpaperDelete.svg?inline'
import wallpaperReset from '../../../../resources/icon/action/wallpaperReset.svg?inline'
import wallpaperSave from '../../../../resources/icon/action/wallpaperSave.svg?inline'
import equalizerSpectrum from '../../../../resources/icon/action/equalizerSpectrum.svg?inline'
import allSources from '../../../../resources/icon/action/allSources.svg?inline'
import disableLx from '../../../../resources/icon/action/disableLx.svg?inline'
import enableLx from '../../../../resources/icon/action/enableLx.svg?inline'
import recallDevice from '../../../../resources/icon/action/recallDevice.svg?inline'
import refreshDevices from '../../../../resources/icon/action/refreshDevices.svg?inline'
import resetModule from '../../../../resources/icon/action/resetModule.svg?inline'
import revertSettings from '../../../../resources/icon/action/revertSettings.svg?inline'
import deskOptions from '../../../../resources/icon/action/deskOptions.svg?inline'
import unmute from '../../../../resources/icon/action/unmute.svg?inline'

const art = {
  allSources,
  deskOptions,
  disableLx,
  enableLx,
  equalizerSpectrum,
  recallDevice,
  refreshDevices,
  resetModule,
  revertSettings,
  unmute,
  volumeUp,
  volumeDown,
  fullscreen,
  backupLibrary,
  albumAnalysisRemove,
  analysisRemove,
  analyzeTrack,
  applyPreset,
  clearInput,
  clearSample,
  ddcCancel,
  ddcDownload,
  ddcImport,
  ddcRemove,
  ddcReset,
  dictionaryRead,
  dictionarySave,
  dictionaryWrite,
  eqZero,
  exportFx,
  focusIsland,
  gpuCancel,
  gpuCheck,
  gpuReset,
  homeDownload,
  importUndo,
  leaveIslandFocus,
  libraryAll,
  lxBackup,
  lxExport,
  lxRemove,
  memoryClear,
  miniReset,
  pauseSlides,
  presetDelete,
  presetSave,
  proxyApply,
  removeCorrection,
  replayStory,
  reportPoster,
  resetKey,
  resetKeys,
  resetScene,
  resetTint,
  resumeSlides,
  sampleDelete,
  sampleImport,
  startCompare,
  stopCompare,
  submenuMore,
  syncExport,
  unbindKey,
  wallpaperAdd,
  wallpaperDelete,
  wallpaperReset,
  wallpaperSave,
  commandPalette,
  skipAhead,
  skipBack,
  stereoSpeakers,
  qualityCheck,
  echoTaps,
  frequencyRange,
  relatedItems,
  selectAll,
  invertSelection,
  sortAscending,
  saveQueue,
  editTags,
  reloadTags,
  downloadSource,
  matchRecording,
  coverView,
  lyricsView,
  immersiveArt,
  playPause,
  playerPicker,
  lyricMatch,
  nextDisplay,
  soundScenes,
  acousticFit,
  viperFx,
  practiceLoop,
  cueSeek,
  voiceTurns,
  transcribe,
  splitStems,
  bassScene,
  cinemaScene,
  liveScene,
  hifiScene,
  chinaScene,
  warmScene,
  sleep,
  homeLibrary,
  podcast,
  playbackTools,
  speedPitch,
  stopPlayback,
  endAfterTrack,
  playList,
  newPlaylist,
  addToPlaylist,
  listRemove,
  checkFiles,
  addFolder,
  playVideo,
  downloadVideo,
  lyricsOptions,
  lyricTiming,
  expandQueue,
  restoreWindow,
  mainWindow,
  edgeHide,
  exitPip,
  updateApp,
  chapters,
  similarTracks,
  playlistFolder,
  downloadAgain,
  eqGraphic,
  eqParametric,
  spatial,
  dynamics,
  fxPreset,
  unlock,
  recenter,
  wordHighlight,
  simulatedWords,
  sheetMusic,
  sourceSwitch,
  songInfo,
  videoInfo,
  videoSearch,
  relatedVideos,
  videoParts,
  related,
  playlistAdd,
  lyricFile,
  lyricOpen,
  lyricDownload,
  seekLine,
  videoFolder,
  locatePlaying,
  undoOrder,
  editTheme,
  fontSmaller,
  fontLarger,
  lock,
  pin,
  unpin,
  add,
  clear,
  comment,
  deduplicate,
  download,
  edit,
  external,
  file,
  findTrack,
  folder,
  locateFile,
  open,
  remove,
  reverse,
  sort,
  settings,
  help,
  create,
  collectionFolder,
  romaji,
  furigana,
  traditional,
  append,
  playNext,
  speed,
  expandCover,
  musicIsland,
  spectrum,
  back,
  pageNext,
  pagePrevious,
  down,
  apply,
  clearSelection,
  refresh,
  track,
  favorite,
  favorited,
  search,
  desktop,
  translate,
  style,
  local,
  history,
  downloads,
  hall,
  hideDetails,
  menu,
  close,
  mini,
  minimize,
  maximize,
  palette,
  repeat,
  repeatOne,
  sequence,
  shuffle,
  stopAfter,
  next,
  previous,
  play,
  pause,
  playSolid,
  pauseSolid,
  volume,
  mute,
  more,
  queue,
  effects,
  playAll
}
export type IconName = keyof typeof art

// Let Chromium parse the same inline SVGs that the drawer will use as masks.
// Only warm registered controls. No hidden DOM, retained image list or remote requests.
export function prepareQueueIcons() {
  for (const name of [
    'manageQueue', 'expandQueue', 'close', 'queuePaused', 'queueFlow', 'locatePlaying',
    'queuePlan', 'queueEntries', 'queuePlayed', 'queueSearch', 'queueMoveNext', 'undoOrder', 'redoOrder'
  ]) {
    if (!Object.hasOwn(art, name)) continue
    const image = new Image()
    image.src = art[name as IconName]
  }
}
export function Icon({ name, cls = '', size }: { name: IconName; cls?: string; size?: number }) {
  return (
    <i
      aria-hidden="true"
      data-icon={name}
      className={'control-icon ' + cls}
      style={{ maskImage: 'url("' + art[name] + '")', width: size, height: size }}
    />
  )
}

export function SegmentSetting({
  title,
  value,
  options,
  disabled,
  change
}: {
  title: string
  value: string
  options: string[][]
  disabled?: (value: string) => boolean
  change: (value: string) => void
}) {
  return (
    <div className="segment-setting">
      <span>{title}</span>
      <Segments
        label={title}
        items={options.map(([, name]) => name)}
        keys={options.map(([key]) => key)}
        disabled={disabled && options.map(([key]) => disabled(key))}
        value={Math.max(
          0,
          options.findIndex(([key]) => key === value)
        )}
        change={(index) => change(options[index][0])}
      />
    </div>
  )
}

// SegmentedControl: one moving selection and one tab stop per group.
export function Segments({
  label,
  items,
  icons,
  keys,
  disabled,
  value,
  change
}: {
  label: string
  items: string[]
  icons?: ReactNode[]
  keys?: string[]
  disabled?: boolean[]
  value: number
  change: (i: number) => void
}) {
  return (
    <div
      className="segments"
      role="group"
      aria-label={label}
      style={{ '--count': items.length, '--index': value } as CSSProperties}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        const enabled = items.map((_, i) => i).filter((i) => !disabled?.[i])
        if (!enabled.length) return
        const n = enabled.length
        const next =
          e.key === 'Home'
            ? enabled[0]
            : e.key === 'End'
              ? enabled[n - 1]
              : enabled[(enabled.indexOf(value) + n + (e.key === 'ArrowRight' ? 1 : -1)) % n]
        change(next)
        e.currentTarget.querySelectorAll('button')[next].focus({ preventScroll: true })
      }}
    >
      {items.map((name, i) => (
        <button
          type="button"
          key={keys?.[i] ?? name}
          data-value={keys?.[i]}
          disabled={disabled?.[i]}
          aria-pressed={value === i}
          tabIndex={(disabled?.[value] ? disabled.findIndex((v) => !v) : value) === i ? 0 : -1}
          onClick={() => change(i)}
        >
          {icons?.[i]}
          {name}
        </button>
      ))}
    </div>
  )
}
