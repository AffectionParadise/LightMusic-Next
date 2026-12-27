import { motionStage } from './motionStage.mjs'

export default function activate(folium) {
  folium.registries.visualizers.register(motionStage(folium, 'custom'))
}
