import { parentPort, workerData } from 'node:worker_threads'
import JSON5 from 'json5'

parentPort?.postMessage(JSON5.parse(workerData))
