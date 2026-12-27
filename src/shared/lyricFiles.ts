// Prefer word-synchronized and multi-voice files to optional line-only copies.
export const lyricFormats = [
  'ttml',
  'amll',
  'lqe',
  'yrc',
  'qrc',
  'krc',
  'lrcx',
  'mrc',
  'lys',
  'alrc',
  'eslrc',
  'spl',
  'lyl',
  'elrc',
  'ksc',
  'trc',
  'dfxp',
  'xml',
  'json',
  'lrc',
  'srt',
  'vtt',
  'webvtt',
  'sbv',
  'smi',
  'sami',
  'ass',
  'ssa',
  'txt'
] as const
export type LyricFormat = (typeof lyricFormats)[number]
export const lyricExtensions: string[] = [...lyricFormats]
// Local import, old sidecars and completed jobs only. Never offer this suffix for downloads.
export const legacyLyric = 'lml'
export const isLyricFormat = (ext: string) => lyricExtensions.includes(ext) || ext === legacyLyric

// Reading a sidecar and accepting a download suffix are separate allowlists.
// Never let a provider choose an executable or a configuration path.
export const interchange = ('890 aqt asc atpj ats aya bcc c cac cap caption chk cin cip clqtt cmft crk csv ctm dat detx dost dtc dv dvbttx edl elr ezt eztxml fcpxml ffmeta flc fpc fte g608 gst htm html imscr imtpro ini inqscr ismt itt jss mcc mvt pac pjs pns psl pst rt rtf scc sdb sif spc spt sptx stl stp sub subtitle ted tek titl tmm tmx trs tsv tt tts ttxt uld ult usf utx vid w32 wsb wsrt xif xmp xsubtitle ytt zeg ' +
  'srv1 srv2 srv3 json3 jsonl smil mpl mpl2 mpsub dks eaf textgrid exb cha chat tei stm rttm mid midi kar cho chordpro chopro abc musicxml mei').split(' ')
export const bitmapFormats = ['sup', 'idx']
export const containers = ['mkv','mka','webm','mp4','m4v','mov','3gp']
export const readableLyrics = [...new Set(['fia', 'awlrc', ...lyricExtensions,...interchange])]
export const subtitleExtensions = [...readableLyrics,...bitmapFormats]
export const sidecarExtensions = readableLyrics.filter(e => !['ini','dat','c','htm','html','dv','xmp','mid','midi','kar','abc'].includes(e))
// Scores and lyrics imported locally never become remote download suffixes.
export const vocalExtensions = [
  'ust', 'tssln', 'ustx', 'ufdata', 'vsqx', 'svp', 's5p', 'vpr', 'ppsf', 'ccs', 'mscx', 'mscz'
]
export const songExtensions = [
  ...sidecarExtensions,
  'mid', 'midi', 'kar', 'rmi', 'vsq', 'kara.json', 'abc', 'ly', 'mxl', 'cdg', 'zip', 'kbp', 'kfn',
  'hrc', 'crd', 'chord', 'pro', 'lyricsfile.yaml', 'lyricsfile.yml', 'lrcwy', 'kdtx',
  'lrcn', 'lrc2', 'elyr', 'sxf', 'jams', 'kra', 'kok', 'jb', 'chart', 'vl', 'emk', 'kleproj',
  ...vocalExtensions
]
export const singingExtensions = [
  'nn', 'xvsq', 'vspx', 'ace', 'acep', 'acet', 'aisp', 'ds', 'dspx', 'tlp', 'tlpx',
  'vvproj', 'vfp', 'vprx', 'ps_project', 'vog', 'y77'
]
export const binarySingingExtensions = ['mtp', 'vshp', 'svip', 'svip3', 'vxf', 'tsmsln', 'tssprj']
// Companion entries need a matching local MIDI. Never scan arbitrary cursor files or databases.
export const manualLyrics = [
  'rlf', 'pk2',
  'cur', 'lyr', 'ccst', ...singingExtensions, ...binarySingingExtensions,
  'toml', 'edn', 'gp', 'gp4', 'gp5', 'gpx', 'krn', 'hum', 'nwctxt', 'onsong', 'tex', 'songpro',
  'usr', 'bin', 'sng', 'foil', 'ppl', 'song', 'pro4', 'pro5', 'pro6', 'ptf', 'sbsong', 'wsg',
  'wow-song', 'ews', 'ewsx', 'sqlite', 'db', 'mdb'
]
export const captionEncodings = ['auto','utf-8','utf-16le','utf-16be','gb18030','big5','shift_jis','euc-kr','windows-1252','windows-1251','windows-1256','iso-8859-8']
