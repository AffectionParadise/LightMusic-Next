import { parentPort, workerData } from 'node:worker_threads'
import { scanPcm } from '../../core/chorusScan'
parentPort?.postMessage(scanPcm(workerData))
