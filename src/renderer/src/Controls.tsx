// Original LightMusic 3.1 SVGs. Masks inherit theme, hover and disabled colors.
import type { CSSProperties } from 'react'
import favorite from '../../../resources/icon/action/favorite.svg?inline'
import favorited from '../../../resources/icon/action/favorited.svg?inline'
import search from '../../../resources/icon/action/search.svg?inline'
import desktop from '../../../resources/icon/lyrics/desktop.svg?inline'
import translate from '../../../resources/icon/lyrics/translate.svg?inline'
import style from '../../../resources/icon/lyrics/style.svg?inline'
import local from '../../../resources/icon/nav/local.svg?inline'
import history from '../../../resources/icon/nav/history.svg?inline'
import downloads from '../../../resources/icon/nav/downloads.svg?inline'
import hall from '../../../resources/icon/nav/hall.svg?inline'
import hideDetails from '../../../resources/icon/window/hideDetails.svg?inline'
import menu from '../../../resources/icon/window/menu.svg?inline'
import close from '../../../resources/icon/window/close.svg?inline'
import mini from '../../../resources/icon/window/mini.svg?inline'
import minimize from '../../../resources/icon/window/minimize.svg?inline'
import maximize from '../../../resources/icon/window/maximize.svg?inline'
import palette from '../../../resources/icon/theme/palette.svg?inline'
import repeat from '../../../resources/icon/mode/repeat.svg?inline'
import repeatOne from '../../../resources/icon/mode/repeatOne.svg?inline'
import sequence from '../../../resources/icon/mode/sequence.svg?inline'
import shuffle from '../../../resources/icon/mode/shuffle.svg?inline'
import stopAfter from '../../../resources/icon/mode/stopAfter.svg?inline'
import next from '../../../resources/icon/player/next.svg?inline'
import previous from '../../../resources/icon/player/previous.svg?inline'
import play from '../../../resources/icon/player/play.svg?inline'
import pause from '../../../resources/icon/player/pause.svg?inline'
import playSolid from '../../../resources/icon/player/playSolid.svg?inline'
import pauseSolid from '../../../resources/icon/player/pauseSolid.svg?inline'
import volume from '../../../resources/icon/player/volume.svg?inline'
import mute from '../../../resources/icon/player/mute.svg?inline'
import more from '../../../resources/icon/player/more.svg?inline'
import queue from '../../../resources/icon/player/queue.svg?inline'
import effects from '../../../resources/icon/player/effects.svg?inline'
import playAll from '../../../resources/icon/player/playAll.svg?inline'
import add from '../../../resources/icon/action/add.svg?inline'
import clear from '../../../resources/icon/action/clear.svg?inline'
import comment from '../../../resources/icon/action/comment.svg?inline'
import deduplicate from '../../../resources/icon/action/deduplicate.svg?inline'
import download from '../../../resources/icon/action/download.svg?inline'
import edit from '../../../resources/icon/action/edit.svg?inline'
import external from '../../../resources/icon/action/external.svg?inline'
import file from '../../../resources/icon/action/file.svg?inline'
import findTrack from '../../../resources/icon/action/findTrack.svg?inline'
import folder from '../../../resources/icon/action/folder.svg?inline'
import locateFile from '../../../resources/icon/action/locateFile.svg?inline'
import open from '../../../resources/icon/action/open.svg?inline'
import remove from '../../../resources/icon/action/remove.svg?inline'
import reverse from '../../../resources/icon/action/reverse.svg?inline'
import sort from '../../../resources/icon/action/sort.svg?inline'
import settings from '../../../resources/icon/app/settings.svg?inline'
import help from '../../../resources/icon/app/help.svg?inline'
import create from '../../../resources/icon/collection/create.svg?inline'
import collectionFolder from '../../../resources/icon/collection/folder.svg?inline'
import romaji from '../../../resources/icon/lyrics/romaji.svg?inline'
import traditional from '../../../resources/icon/lyrics/traditional.svg?inline'
import append from '../../../resources/icon/player/append.svg?inline'
import playNext from '../../../resources/icon/player/playNext.svg?inline'
import speed from '../../../resources/icon/player/speed.svg?inline'
import expandCover from '../../../resources/icon/player/expandCover.svg?inline'
import spectrum from '../../../resources/icon/player/spectrum.svg?inline'
import back from '../../../resources/icon/page/back.svg?inline'
import pageNext from '../../../resources/icon/page/next.svg?inline'
import pagePrevious from '../../../resources/icon/page/previous.svg?inline'
import down from '../../../resources/icon/form/down.svg?inline'
import apply from '../../../resources/icon/action/apply.svg?inline'
import clearSelection from '../../../resources/icon/action/clearSelection.svg?inline'
import refresh from '../../../resources/icon/action/refresh.svg?inline'
import track from '../../../resources/icon/media/track.svg?inline'
import fontSmaller from '../../../resources/icon/view/fontSmaller.svg?inline'
import fontLarger from '../../../resources/icon/view/fontLarger.svg?inline'
import lock from '../../../resources/icon/window/lock.svg?inline'
import pin from '../../../resources/icon/window/pin.svg?inline'
import unpin from '../../../resources/icon/window/unpin.svg?inline'

import unlock from '../../../resources/icon/action/unlock.svg?inline'
import recenter from '../../../resources/icon/action/recenter.svg?inline'
import wordHighlight from '../../../resources/icon/action/wordHighlight.svg?inline'
import simulatedWords from '../../../resources/icon/action/simulatedWords.svg?inline'
import sheetMusic from '../../../resources/icon/action/sheetMusic.svg?inline'
import sourceSwitch from '../../../resources/icon/action/sourceSwitch.svg?inline'
import songInfo from '../../../resources/icon/action/songInfo.svg?inline'
import videoInfo from '../../../resources/icon/action/videoInfo.svg?inline'
import videoSearch from '../../../resources/icon/action/videoSearch.svg?inline'
import relatedVideos from '../../../resources/icon/action/relatedVideos.svg?inline'
import videoParts from '../../../resources/icon/action/videoParts.svg?inline'
import related from '../../../resources/icon/action/related.svg?inline'
import playlistAdd from '../../../resources/icon/action/playlistAdd.svg?inline'
import lyricFile from '../../../resources/icon/action/lyricFile.svg?inline'
import lyricOpen from '../../../resources/icon/action/lyricOpen.svg?inline'
import lyricDownload from '../../../resources/icon/action/lyricDownload.svg?inline'
import seekLine from '../../../resources/icon/action/seekLine.svg?inline'
import videoFolder from '../../../resources/icon/action/videoFolder.svg?inline'
import locatePlaying from '../../../resources/icon/action/locatePlaying.svg?inline'
import undoOrder from '../../../resources/icon/action/undoOrder.svg?inline'
import editTheme from '../../../resources/icon/action/editTheme.svg?inline'

const art = {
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
  traditional,
  append,
  playNext,
  speed,
  expandCover,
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
export function Icon({ name, cls = '' }: { name: IconName; cls?: string }) {
  return (
    <i
      aria-hidden="true"
      className={'control-icon ' + cls}
      style={{ maskImage: 'url("' + art[name] + '")' }}
    />
  )
}

export function SegmentSetting({
  title,
  value,
  options,
  change
}: {
  title: string
  value: string
  options: string[][]
  change: (value: string) => void
}) {
  return (
    <div className="segment-setting">
      <span>{title}</span>
      <Segments
        label={title}
        items={options.map(([, name]) => name)}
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
  value,
  change
}: {
  label: string
  items: string[]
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
        const n = items.length
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : (value + n + (e.key === 'ArrowRight' ? 1 : -1)) % n
        change(next)
        e.currentTarget.querySelectorAll('button')[next].focus({ preventScroll: true })
      }}
    >
      {items.map((name, i) => (
        <button
          key={name}
          aria-pressed={value === i}
          tabIndex={value === i ? 0 : -1}
          onClick={() => change(i)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
