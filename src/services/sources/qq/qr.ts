import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { generate, parser, type Packet } from 'mqtt-packet'
import { musicRpc } from '../../integrations/qqAccount'
import type { AccountClient, ProviderAccount } from '../../integrations/sourceAccount'
import { obj, json } from '../../media/remote'

const owners = new WeakMap<AccountClient, string>()
export function verifyQQOwner(client: AccountClient, id: string) {
  const owner = owners.get(client)
  if (owner && owner !== id) throw Error('expired')
}

const moduleName = 'music.login.LoginServer'
type Approval = { uin: string; key: string }
type Status = 'pending' | 'scanned' | 'expired' | 'failed' | Approval

// Only listen for the challenge just issued by QQ Music. Never accept a broker,
// subscription or authentication URL from a response or the renderer.
async function connect(id: string, signal: AbortSignal, timeout: number) {
  signal.throwIfAborted()
  const topic = 'management.qrcode_login/' + id
  const socket = new WebSocket('wss://mu.y.qq.com/ws/handshake', 'mqtt')
  socket.binaryType = 'arraybuffer'
  const protocolVersion = 5
  const decoder = parser({ protocolVersion })
  let resolve!: () => void, reject!: (reason: Error) => void
  const ready = new Promise<void>((done, failed) => {
    resolve = done
    reject = failed
  })
  let state: Status = 'pending'
  let subscribed = false
  let closed = false
  let heartbeat: NodeJS.Timeout | undefined
  const deadline = setTimeout(fail, timeout)
  function close() {
    closed = true
    clearTimeout(deadline)
    clearInterval(heartbeat)
    signal.removeEventListener('abort', fail)
    socket.onmessage = socket.onopen = socket.onclose = socket.onerror = null
    socket.close()
  }
  function fail(reason?: unknown) {
    if (closed) return
    state = 'failed'
    close()
    reject(Error(reason === 'limit' ? 'limit' : 'network'))
  }
  function send(packet: Packet) {
    try {
      socket.send(generate(packet, { protocolVersion }))
    } catch {
      fail()
    }
  }
  signal.addEventListener('abort', fail, { once: true })
  socket.onclose = socket.onerror = fail
  socket.onopen = () =>
    send({
      cmd: 'connect',
      clientId: String(Date.now()) + randomInt(1000, 10000),
      clean: true,
      protocolVersion,
      keepalive: 45,
      properties: {
        authenticationMethod: 'pass',
        userProperties: {
          tmeAppID: 'qqmusic',
          business: 'management',
          hashTag: id,
          clientTag: 'management.user',
          userID: id
        }
      }
    })
  socket.onmessage = ({ data }) => {
    try {
      if (
        !(data instanceof ArrayBuffer) ||
        data.byteLength > 65536 ||
        decoder.parse(Buffer.from(data)) > 65536
      )
        fail()
    } catch {
      fail()
    }
  }
  decoder.on('error', fail)
  decoder.on('packet', (packet) => {
    if (closed) return
    if (packet.cmd === 'connack') {
      // MQTT 5 server migration. Only reconnect to the fixed TLS origin, never
      // to the raw host/IP supplied in a broker's Server Reference property.
      if (!subscribed && (packet.reasonCode === 0x9c || packet.reasonCode === 0x9d)) {
        close()
        resolve()
        return
      }
      if (packet.reasonCode === 0x9f) return fail('limit')
      if (packet.reasonCode !== 0 || subscribed) return fail()
      send({
        cmd: 'subscribe',
        messageId: 1,
        subscriptions: [{ topic, qos: 0 }],
        properties: { userProperties: { authorization: 'tmelogin', pubsub: 'unicast' } }
      })
    } else if (packet.cmd === 'suback') {
      if (subscribed || packet.messageId !== 1 || packet.granted[0] !== 0) return fail()
      clearTimeout(deadline)
      subscribed = true
      heartbeat = setInterval(() => send({ cmd: 'pingreq' }), 30000)
      resolve()
    } else if (packet.cmd === 'disconnect') fail()
    else if (subscribed && packet.cmd === 'publish' && packet.topic === topic && !packet.retain) {
      const type = packet.properties?.userProperties?.type
      if (type === 'scanned') state = 'scanned'
      if (type === 'canceled' || type === 'timeout') {
        state = 'expired'
        close()
      }
      if (type === 'loginFailed') fail()
      if (type !== 'cookies') return
      const cookies = obj(obj(json(packet.payload.toString())).cookies)
      const uin = String(obj(cookies.qqmusic_uin).value)
      const key = obj(cookies.qqmusic_key).value
      if (
        !/^[1-9]\d{0,15}$/.test(uin) ||
        !Number.isSafeInteger(Number(uin)) ||
        typeof key !== 'string' ||
        !key ||
        key.length > 2048
      )
        return fail()
      state = { uin, key }
      close()
    }
  })
  await ready
  if (!subscribed) return
  return (): Status => state
}

async function subscribe(id: string, signal: AbortSignal) {
  const until = Date.now() + 12000
  for (const pause of [0, 250, 500, 1000]) {
    if (pause) await delay(pause, undefined, { signal })
    const remaining = until - Date.now()
    if (remaining <= 0) break
    const read = await connect(id, signal, remaining)
    if (read) return read
  }
  throw Error('qrInterrupted')
}

export const qqChallenge: NonNullable<ProviderAccount['challenge']> = async (client) => {
  // The web caller's version belongs in the request parameters, separate from LoginServer's comm.
  const data = await musicRpc(client, moduleName, 'CreateQRCode', { tmeAppID: 'qqmusic', ct: 24, cv: 4747474 })
  const id = data.qrcodeID
  const image = data.qrcode
  if (
    typeof id !== 'string' ||
    !/^[\w-]{8,512}$/.test(id) ||
    typeof image !== 'string' ||
    image.length > 300000 ||
    !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(image)
  )
    throw Error('invalid')
  const read = await subscribe(id, client.signal)
  return {
    image,
    async check() {
      client.signal.throwIfAborted()
      const state = read()
      if (state === 'failed') throw Error('qrInterrupted')
      if (typeof state === 'string') return state
      const result = await musicRpc(client, moduleName, 'Login', {
        musicid: Number(state.uin),
        qrCodeID: id,
        token: state.key
      }).catch(() => {
        throw Error('qrInterrupted')
      })
      client.signal.throwIfAborted()
      if (String(result.musicid) !== state.uin) throw Error('expired')
      if (typeof result.musickey === 'string' && result.musickey)
        await client.acceptQQLogin?.(state.uin, result.musickey)
      owners.set(client, state.uin)
      return 'confirmed'
    }
  }
}
