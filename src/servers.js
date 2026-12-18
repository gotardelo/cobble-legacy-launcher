// Deixa o servidor salvo na lista do "Multijogador" (servers.dat, formato NBT sem compressão).
// Mantém os servidores que o jogador já tinha; só adiciona ou atualiza o nosso.
const fsp = require('fs/promises');
const path = require('path');

// ---------- leitor/escritor NBT mínimo (todos os tipos) ----------
function readTag(buf, pos, type) {
  switch (type) {
    case 1: return [buf.readInt8(pos), pos + 1];
    case 2: return [buf.readInt16BE(pos), pos + 2];
    case 3: return [buf.readInt32BE(pos), pos + 4];
    case 4: return [buf.readBigInt64BE(pos), pos + 8];
    case 5: return [buf.readFloatBE(pos), pos + 4];
    case 6: return [buf.readDoubleBE(pos), pos + 8];
    case 7: { const n = buf.readInt32BE(pos); return [buf.subarray(pos + 4, pos + 4 + n), pos + 4 + n]; }
    case 8: { const n = buf.readUInt16BE(pos); return [buf.toString('utf8', pos + 2, pos + 2 + n), pos + 2 + n]; }
    case 9: {
      const elemType = buf.readInt8(pos); const n = buf.readInt32BE(pos + 1); pos += 5;
      const items = [];
      for (let i = 0; i < n; i++) { let v; [v, pos] = readTag(buf, pos, elemType); items.push(v); }
      return [{ elemType, items }, pos];
    }
    case 10: {
      const map = new Map();
      for (;;) {
        const t = buf.readInt8(pos); pos += 1;
        if (t === 0) break;
        let name; [name, pos] = readTag(buf, pos, 8);
        let v; [v, pos] = readTag(buf, pos, t);
        map.set(name, { type: t, value: v });
      }
      return [map, pos];
    }
    case 11: case 12: {
      const n = buf.readInt32BE(pos); pos += 4; const size = type === 11 ? 4 : 8; const arr = [];
      for (let i = 0; i < n; i++, pos += size) arr.push(type === 11 ? buf.readInt32BE(pos) : buf.readBigInt64BE(pos));
      return [arr, pos];
    }
    default: throw new Error(`Tag NBT desconhecida: ${type}`);
  }
}

function writeTag(type, value, out) {
  const b = (n) => Buffer.alloc(n);
  switch (type) {
    case 1: { const x = b(1); x.writeInt8(value); out.push(x); break; }
    case 2: { const x = b(2); x.writeInt16BE(value); out.push(x); break; }
    case 3: { const x = b(4); x.writeInt32BE(value); out.push(x); break; }
    case 4: { const x = b(8); x.writeBigInt64BE(BigInt(value)); out.push(x); break; }
    case 5: { const x = b(4); x.writeFloatBE(value); out.push(x); break; }
    case 6: { const x = b(8); x.writeDoubleBE(value); out.push(x); break; }
    case 7: { const x = b(4); x.writeInt32BE(value.length); out.push(x, Buffer.from(value)); break; }
    case 8: { const s = Buffer.from(String(value), 'utf8'); const x = b(2); x.writeUInt16BE(s.length); out.push(x, s); break; }
    case 9: {
      const x = b(5); x.writeInt8(value.items.length ? value.elemType : 0); x.writeInt32BE(value.items.length, 1); out.push(x);
      for (const v of value.items) writeTag(value.elemType, v, out);
      break;
    }
    case 10: {
      for (const [name, tag] of value) {
        const t = b(1); t.writeInt8(tag.type); out.push(t);
        writeTag(8, name, out);
        writeTag(tag.type, tag.value, out);
      }
      out.push(Buffer.from([0]));
      break;
    }
    case 11: case 12: {
      const size = type === 11 ? 4 : 8; const x = b(4 + value.length * size); x.writeInt32BE(value.length);
      value.forEach((v, i) => (type === 11 ? x.writeInt32BE(v, 4 + i * size) : x.writeBigInt64BE(BigInt(v), 4 + i * size)));
      out.push(x); break;
    }
    default: throw new Error(`Tag NBT desconhecida: ${type}`);
  }
}

function parseRoot(buf) {
  if (buf.readInt8(0) !== 10) throw new Error('servers.dat inválido');
  const [, p] = readTag(buf, 1, 8); // nome da raiz (vazio)
  const [root] = readTag(buf, p, 10);
  return root;
}

function serializeRoot(root) {
  const out = [Buffer.from([10])];
  writeTag(8, '', out);
  writeTag(10, root, out);
  return Buffer.concat(out);
}

// ---------- servidor na lista ----------
const norm = (ip) => String(ip || '').trim().toLowerCase().replace(/:25565$/, '');

async function ensureServerListed(root, server) {
  if (!server || !server.address) return;
  const ip = server.port && Number(server.port) !== 25565 ? `${server.address}:${server.port}` : server.address;
  const file = path.join(root, 'servers.dat');

  let data = new Map();
  try {
    data = parseRoot(await fsp.readFile(file));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      // Arquivo estragado: guarda uma cópia antes de recriar.
      await fsp.copyFile(file, `${file}.bak`).catch(() => {});
      data = new Map();
    }
  }

  let list = data.get('servers');
  if (!list || list.type !== 9 || (list.value.items.length && list.value.elemType !== 10)) {
    list = { type: 9, value: { elemType: 10, items: [] } };
    data.set('servers', list);
  }
  list.value.elemType = 10;
  const items = list.value.items;

  const existing = items.find((s) => s.get('ip') && norm(s.get('ip').value) === norm(ip));
  if (existing) {
    if (existing.get('name') && existing.get('name').value === server.name && existing.get('ip').value === ip) return;
    existing.set('name', { type: 8, value: server.name || ip });
    existing.set('ip', { type: 8, value: ip });
  } else {
    const entry = new Map();
    entry.set('name', { type: 8, value: server.name || ip });
    entry.set('ip', { type: 8, value: ip });
    items.unshift(entry); // aparece em primeiro na lista
  }

  await fsp.mkdir(root, { recursive: true });
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, serializeRoot(data));
  await fsp.rename(tmp, file);
}

module.exports = { ensureServerListed, parseRoot, serializeRoot };
