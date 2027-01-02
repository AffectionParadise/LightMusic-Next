export const commonsFile = {
  ns: 6,
  pageid: 37,
  title: 'File:夜曲.flac',
  imageinfo: [
    {
      url: 'https://upload.wikimedia.org/wikipedia/commons/0/01/夜曲.flac?utm_source=commons.wikimedia.org',
      mime: 'audio/x-flac',
      duration: 175,
      size: 16000000,
      sha1: 'c'.repeat(40),
      extmetadata: {
        ObjectName: { value: '夜曲' },
        Artist: { value: 'Composer: Test; Performer: 原唱' },
        LicenseShortName: { value: 'CC0' },
        LicenseUrl: { value: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en' }
      }
    }
  ]
}

// Ayane 自制的 CC0 测试噪声。只固定旧曲目的身份，不缓存许可或媒体地址。
// 原始说明见 https://commons.wikimedia.org/wiki/File:340_nK_Black_Noise.flac
export const commonsSignal = {
  id: '59543465',
  term: '340 nK Black Noise.flac',
  title: '340 nK Black Noise',
  artist: 'Ayane',
  hash: '311dad291d36d384488df7ac601310dd1a09a9f7',
  // 对已通过文件摘要校验的原件跳过 FLAC 元数据块，单独固定全部压缩音频帧的 SHA-256。
  frames: '89dabd0d14a26f74325c817ff54691271251f34ce756c036cd84cbc679b994a9',
  size: 814528,
  duration: 10.000022675736961,
  bits: 16,
  hz: 44100,
  tier: 999000
}
