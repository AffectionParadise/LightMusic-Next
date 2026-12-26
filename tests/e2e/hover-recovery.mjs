import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'

// Small, isolated DOM samples for the shipped renderer styles. The regular
// app tests exercise the corresponding menu, playback and dialog handlers.
const samples = [
  ['local more', '<div class="music-group"><button class="music-group-more">More</button></div>'],
  ['card more', '<div class="tile"><button class="btn resource-more">More</button></div>'],
  ['card play', '<div class="tile"><button class="btn tile-play">Play</button></div>'],
  [
    'video more',
    '<div class="video-card"><div class="video-actions"><button class="btn resource-more">More</button></div></div>'
  ],
  [
    'account subscription',
    '<div class="account-items"><div class="tile"><button class="btn account-subscribe">Follow</button></div></div>'
  ],
  [
    'shortcut',
    '<div class="shortcut-entry"><label class="shortcut-field"><input class="hotkey" readonly><span class="control-icon"></span></label></div>'
  ],
  [
    'saved video',
    '<div class="video-card"><button class="video-poster">Video</button><div class="video-actions"><button class="btn" aria-pressed="true"></button></div></div>'
  ],
  [
    'selected chart',
    '<ol class="leaders-list"><li aria-current="true" data-leader="2"><button class="leader-play"><span class="leader-art"><img alt="A"><span class="playing-mark"></span></span></button></li></ol>'
  ],
  [
    'open menu',
    '<div class="video-card"><button class="video-poster">A</button><div class="video-actions"><button class="btn" aria-expanded="true"></button></div></div>'
  ],
  [
    'local album',
    '<div class="music-group"><button class="music-card">A</button><button class="music-group-more"></button><button class="btn tile-play"></button></div>'
  ],
  [
    'favorite',
    '<div class="fav-result"><button class="fav-open">A</button><button class="btn tile-play"></button></div>'
  ],
  [
    'local toolbar',
    '<div class="local-music"><div class="music-toolbar-group"><button>Tools</button></div></div>'
  ],
  [
    'video',
    '<div class="video-card"><button class="video-poster"><img alt="A"><span class="video-launch"></span></button><div class="video-actions"><button class="btn"></button></div></div>'
  ],
  ['episode', '<article class="bili-episode-card video-card"><button>Episode</button></article>'],
  [
    'video detail cover',
    '<button class="bili-window-cover-wrap"><span class="bili-window-cover">A</span><span class="bili-window-cover-play"></span></button>'
  ],
  [
    'chart row',
    '<ol class="leaders-list"><li data-leader="1"><button class="leader-play"><span class="leader-art"><img alt="A"><span class="control-icon"></span></span></button></li></ol>'
  ],
  ['chart icon', '<button class="chart-preview-link">Top 3<span class="control-icon"></span></button>'],
  [
    'download',
    '<div class="download-center" data-multi="false"><div class="job"><button>Details</button><span class="dl-check"></span></div></div>'
  ],
  [
    'download cover',
    '<div class="dl-track"><button class="dl-art">A<span class="dl-play"></span></button></div>'
  ],
  ['account row', '<div class="account-entry" tabindex="0"><button>More</button></div>'],
  ['cloud', '<button class="account-link cloud-link">Cloud</button>'],
  ['recommendations', '<button class="account-link recommendation-link">Feed</button>'],
  ['source record', '<div class="lx-record"><button>Details</button></div>'],
  [
    'mini',
    '<div class="mini-strip expand-art text-shade mini-pairs"><button class="mini-art">A</button><div class="mini-lyric"><b>A</b><b>B</b></div><div class="mini-transport"></div></div>'
  ],
  [
    'dock',
    '<div class="playback-bar" data-custom><button>Tools</button><span class="bar-divider"></span><span>Extra</span></div>'
  ],
  [
    'volume',
    '<div class="volume"><button>Mute</button><input type="range"><output><span class="exact-value"></span></output></div>'
  ],
  ['slider', '<label class="slider-row"><input type="range"><output>12</output></label>'],
  ['equalizer', '<div class="studio"><div class="viper-bands"><div><input type="range"></div></div></div>'],
  ['parametric', '<div class="studio"><div class="param-grid"><button>+</button></div></div>'],
  ['settings info', '<button class="setting-info">Help</button>'],
  ['page tab', '<div class="page-tabs"><button>1</button></div>'],
  [
    'segment',
    '<div class="segment-nav" data-level="primary"><div class="segments"><button>1</button></div></div>'
  ],
  ['segment page', '<button class="segment-page">Next</button>'],
  [
    'track number',
    '<div class="track-line"><button class="number"><span>1</span><span class="hoverPlay"></span></button></div>'
  ],
  ['track action', '<div class="track-line"><div class="track-actions"><button>A</button></div></div>'],
  [
    'MV',
    '<div class="track-line"><button class="bound-mv"><span class="mv-badge">MV</span><span class="mv-play"></span></button></div>'
  ],
  ['artist', '<div class="song"><button class="credit">Artist</button></div>'],
  ['album', '<div class="resource-song"><button class="credit">Album</button></div>'],
  ['playlist', '<div class="playlist-description"><button>Expand</button></div>'],
  ['search', '<div class="lookup-field"><button class="search-submit">Go</button></div>'],
  ['search more', '<button class="search-row-more">More</button>'],
  [
    'recent term',
    '<div class="lookup-chip"><button class="lookup-keyword">History<svg></svg></button></div>'
  ],
  ['remove term', '<div class="lookup-chip"><button class="lookup-remove">Clear</button></div>'],
  ['hot search', '<div class="trending-terms"><button>Hot<svg></svg></button></div>'],
  ['history cover', '<button class="hist-cover">Play<span class="hist-hover"></span></button>'],
  [
    'history week',
    '<div class="hist-week-plot"><button><i></i><small>Sun</small></button><span></span></div>'
  ],
  ['history count', '<div class="hist-selection"><button class="hist-count">3</button></div>'],
  ['history select', '<div class="hist-pick"><button>Select</button></div>'],
  ['annual history', '<button class="annual-history">History</button>'],
  ['annual tools', '<div class="annual-head"><button class="btn">More</button></div>'],
  ['comment like', '<button class="comment-tool">Like</button>'],
  ['comment avatar', '<button class="comment-avatar">U</button>'],
  ['comment author', '<button class="comment-author">Author</button>'],
  ['reply', '<button class="reply-toggle">Reply</button>'],
  [
    'lyrics',
    '<div class="lyric-scroll"><div class="line"><button class="line-body">Line</button><span class="stamp"></span></div></div>'
  ],
  ['player collapse', '<button class="collapse">Close</button>'],
  ['Folia', '<button class="btn folia-launch">Lyrics</button>'],
  ['Folia menu', '<div class="folia-actions"><button class="btn">More</button></div>'],
  ['Folia notice', '<div class="folia-notice"><button class="btn">Info</button></div>'],
  [
    'desktop lyrics',
    '<div class="desk-bar"><button class="desk-reset-size"><span>Reset</span></button></div>'
  ],
  ['dev tools', '<div class="dev-query"><div><button>Query</button></div></div>'],
  ['scratch', '<button class="btn scratch-handle slim"><b>Tools</b></button>'],
  ['spinner', '<div class="lm-spinner"><button>+</button></div>'],
  ['clear', '<div class="filter"><button class="field-clear">Clear</button></div>'],
  ['queue', '<div class="queue-board"><button class="qb-note">Find</button></div>'],
  ['search tab', '<div class="lookup-tabs"><button>Music</button></div>'],
  ['palette', '<div class="color-presets"><button>Blue</button></div>'],
  ['precision', '<div class="exact-value"><button class="exact-readout">10</button></div>']
]

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-hover-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  // Fix geometry only. No duplicate copies of the interaction rules.
  await page.addStyleTag({
    content: `
    #hover-samples { position: fixed; z-index: 100000; inset: 0; display: grid; place-items: center; }
    #hover-samples *, #hover-samples ::before, #hover-samples ::after {
      transition: none !important; animation: none !important;
    }
    #hover-samples #sample, #hover-samples #sample * {
      position: relative !important; width: 140px !important; height: 64px !important;
      min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important;
    }
    #sample [data-hit] { display: block !important; flex: none !important; }
    #sample [data-hit] *, #sample .stamp, #sample .volume output, #sample .volume output * { pointer-events: none !important; }
    #sample [data-hit] { z-index: 50 !important; }
    #sample .volume { align-items: flex-start !important; }
    #sample .lyric-scroll, #sample .playback-bar { inset: auto !important; }
  `
  })
  await page.evaluate(() => {
    const panel = document.createElement('section')
    panel.id = 'hover-samples'
    panel.innerHTML = '<div id="sample"></div><dialog><button>OK</button></dialog>'
    document.querySelector('main').append(panel)
  })
  const read = () =>
    page.evaluate(() => {
      const out = {}
      const props = [
        'opacity',
        'visibility',
        'backgroundColor',
        'color',
        'borderTopColor',
        'boxShadow',
        'scale',
        'translate',
        'transform',
        'textDecorationLine',
        'pointerEvents',
        'display'
      ]
      for (const [i, el] of document.querySelectorAll('#sample *').entries()) {
        // The shortcut field is still recording. Compare its label and icon,
        // leaving the text input's own editing ring intact.
        if (el.matches('input.hotkey')) continue
        for (const pseudo of ['', '::after', '::before']) {
          const s = getComputedStyle(el, pseudo || null)
          if (pseudo && s.content === 'none') continue
          for (const p of props) out[i + pseudo + '.' + p] = s[p]
        }
      }
      return out
    })
  const failures = []
  for (const [name, markup] of samples) {
    await page.mouse.move(5, 5)
    const pos = await page.evaluate((markup) => {
      const sample = document.querySelector('#sample')
      sample.innerHTML = markup
      const b = sample.querySelector('button, input')
      b.setAttribute('data-hit', '')
      const r = b.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    }, markup)
    const idle = await read()
    await page.mouse.move(...pos)
    const over = await read()
    const current = await page.locator('#sample [data-hit]').boundingBox()
    assert.ok(current?.width && current.height, name + ' size')
    await page.mouse.click(current.x + current.width / 2, current.y + current.height / 2)
    await page.mouse.move(6, 6)
    const focus = () =>
      page.evaluate(() => document.activeElement.matches('#sample [data-hit]:not(:hover)'))
    if (!(await focus())) {
      failures.push(
        name +
          ' missed ' +
          pos +
          ' ' +
          (await page.evaluate(
            ([x, y]) => [
              document.elementFromPoint(x, y)?.outerHTML.slice(0, 115),
              document.activeElement.outerHTML.slice(0, 72)
            ],
            pos
          ))
      )
      continue
    }
    const click = await read()
    await page.evaluate(() => document.querySelector('#hover-samples dialog').showModal())
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('#hover-samples dialog[open]'))
    assert.ok(
      await page.locator('#sample [data-hit]').evaluate((el) => el.matches(':focus-visible')),
      name + ' keyboard return'
    )
    const keys = await read()
    await page.mouse.move(9, 9)
    const after = await read()
    const diff = (s) => Object.keys(idle).filter((k) => s[k] !== idle[k])
    if (!(await focus())) failures.push(name + ' lost focus')
    if (!diff(over).length && !diff(keys).length) failures.push(name + ' no feedback')
    if (diff(click).length || diff(after).length)
      failures.push(
        name +
          ' ' +
          (diff(click).length ? 'click' : 'Esc') +
          ' ' +
          diff(diff(click).length ? click : after).join(',')
      )
  }
  console.log(samples.length + ' samples, ' + failures.length + ' failures')
  if (failures.length) console.log(failures.join('\n'))
  assert.equal(failures.length, 0)
} finally {
  await app.close()
}
