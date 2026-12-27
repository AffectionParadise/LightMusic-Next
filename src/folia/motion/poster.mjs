import { choice, label, mountType } from './kinetic.mjs'

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'poster',
    label: label('动感海报', 'Motion Poster'),
    settings: [
      choice('layout', '文字构图', 'Composition', [
        ['offset', '交错', 'Staggered'],
        ['center', '居中', 'Centered'],
        ['flush', '齐左', 'Flush left']
      ]),
      choice('camera', '运镜', 'Camera', [
        ['push', '推进', 'Push in'],
        ['pan', '横移', 'Pan'],
        ['fixed', '固定', 'Fixed']
      ]),
      {
        key: 'travel',
        type: 'number',
        label: label('运镜幅度', 'Camera travel'),
        min: 0,
        max: 100,
        step: 5,
        defaultValue: 65
      },
      {
        key: 'highlight',
        type: 'boolean',
        label: label('逐字高亮', 'Timed highlights'),
        defaultValue: true
      },
      { key: 'orbit', type: 'boolean', label: label('唱片刻度', 'Record dial'), defaultValue: true }
    ],
    mount: (container, ctx) => mountType(container, ctx, folium, 'poster')
  })
}
