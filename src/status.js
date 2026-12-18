// Consulta o status de um servidor Minecraft (protocolo "Server List Ping",
// o mesmo da lista de servidores do jogo): online/offline, jogadores, ping, MOTD e ícone.
const net = require('net');
const dns = require('dns').promises;

const PROTOCOL_1_21_1 = 767;

function varInt(value) {
  const bytes = [];
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

function readVarInt(buf, offset) {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (true) {
    if (pos >= buf.length) return null; // ainda não chegou tudo
    const b = buf[pos++];
    result |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return { value: result, size: pos - offset };
    shift += 7;
    if (shift > 35) throw new Error('VarInt inválido');
  }
}

function packet(id, ...parts) {
  const body = Buffer.concat([varInt(id), ...parts]);
  return Buffer.concat([varInt(body.length), body]);
}

function mcString(s) {
  const b = Buffer.from(s, 'utf8');
  return Buffer.concat([varInt(b.length), b]);
}

// Endereços como "play.servidor.com" podem usar registro SRV para apontar outra porta/host
async function resolveAddress(host, port) {
  if (net.isIP(host) || port !== 25565) return { host, port };
  try {
    const records = await dns.resolveSrv(`_minecraft._tcp.${host}`);
    if (records && records.length) return { host: records[0].name, port: records[0].port };
  } catch {
    // sem SRV: usa o endereço como está
  }
  return { host, port };
}

// Converte o MOTD (texto ou componente JSON de chat) em texto puro
function motdText(desc) {
  if (!desc) return '';
  if (typeof desc === 'string') return desc.replace(/§./g, '');
  let out = desc.text || '';
  if (Array.isArray(desc.extra)) out += desc.extra.map(motdText).join('');
  return out.replace(/§./g, '');
}

function pingServer(address, port = 25565, timeoutMs = 5000) {
  return new Promise(async (resolve) => {
    const offline = (reason) => resolve({ online: false, reason });
    let target;
    try {
      target = await resolveAddress(address, port);
    } catch {
      return offline('dns');
    }

    const socket = net.createConnection({ host: target.host, port: target.port });
    let buf = Buffer.alloc(0);
    let sentAt = 0;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs, () => finish({ online: false, reason: 'timeout' }));
    socket.on('error', (e) => finish({ online: false, reason: e.code || 'erro' }));

    socket.on('connect', () => {
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(target.port);
      socket.write(packet(0x00, varInt(PROTOCOL_1_21_1), mcString(address), portBuf, varInt(1)));
      sentAt = Date.now();
      socket.write(packet(0x00));
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      try {
        const len = readVarInt(buf, 0);
        if (!len || buf.length < len.size + len.value) return;
        const latency = Date.now() - sentAt;
        let off = len.size;
        const id = readVarInt(buf, off);
        off += id.size;
        const strLen = readVarInt(buf, off);
        off += strLen.size;
        const data = JSON.parse(buf.slice(off, off + strLen.value).toString('utf8'));
        finish({
          online: true,
          latency,
          players: {
            online: (data.players && data.players.online) || 0,
            max: (data.players && data.players.max) || 0,
            // alguns servidores usam a lista para mostrar textos; só aceitamos nicks válidos
            sample: ((data.players && data.players.sample) || [])
              .map((p) => p && p.name)
              .filter((n) => typeof n === 'string' && /^[A-Za-z0-9_]{3,16}$/.test(n)),
          },
          version: data.version && data.version.name,
          motd: motdText(data.description),
          favicon: typeof data.favicon === 'string' && data.favicon.startsWith('data:image/') ? data.favicon : null,
        });
      } catch (e) {
        finish({ online: false, reason: 'resposta inválida' });
      }
    });
  });
}

module.exports = { pingServer };
