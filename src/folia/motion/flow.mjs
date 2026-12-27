import { choice, label, mountType } from './kinetic.mjs'

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'flow',
    label: label('流动排版', 'Flow Type'),
    settings: [
      choice('movement', '跟随方式', 'Movement', [
        ['follow', '逐词跟随', 'Follow words'],
        ['wave', '波浪起伏', 'Wave'],
        ['still', '固定镜头', 'Fixed']
      ]),
      {
        key: 'underline',
        type: 'boolean',
        label: label('流动下划线', 'Gliding underline'),
        defaultValue: true
      }
    ],
    mount: (container, ctx) => mountType(container, ctx, folium, 'flow')
  })
}
