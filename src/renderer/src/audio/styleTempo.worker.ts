import { estimateBpm } from '../../../../third-party/folia/mods/extensions/bpm-style-director/estimator.mjs'

self.onmessage = ({ data }) => self.postMessage(estimateBpm(data.samples, data.rate))
