// Contas: login Microsoft (via msmc) e modo offline (apenas nick).
// O token de renovação da Microsoft é salvo criptografado com o safeStorage do sistema.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, safeStorage } = require('electron');
const { Authenticator } = require('minecraft-launcher-core');

let msmcModule = null;
async function msmc() {
  // import dinâmico funciona tanto se o pacote for ESM quanto CommonJS
  if (!msmcModule) {
    const mod = await import('msmc');
    msmcModule = mod.Auth ? mod : mod.default;
  }
  return msmcModule;
}

const file = () => path.join(app.getPath('userData'), 'accounts.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return { selected: null, list: [] };
  }
}

function save(data) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(data, null, 2));
}

function encrypt(text) {
  if (safeStorage.isEncryptionAvailable()) return { enc: true, v: safeStorage.encryptString(text).toString('base64') };
  return { enc: false, v: text };
}

function decrypt(obj) {
  if (!obj) return null;
  return obj.enc ? safeStorage.decryptString(Buffer.from(obj.v, 'base64')) : obj.v;
}

// O que vai para a interface (sem tokens)
function publicView(data) {
  return {
    selected: data.selected,
    list: data.list.map(({ id, type, name, uuid }) => ({ id, type, name, uuid })),
  };
}

function upsert(account) {
  const data = load();
  data.list = data.list.filter((a) => a.id !== account.id);
  data.list.push(account);
  data.selected = account.id;
  save(data);
  return publicView(data);
}

async function loginMicrosoft() {
  const { Auth } = await msmc();
  const auth = new Auth('select_account');
  const xbox = await auth.launch('electron', { width: 520, height: 680, title: 'Entrar com Microsoft' });
  const mc = await xbox.getMinecraft();
  const profile = mc.profile;
  if (!profile || !profile.id) {
    throw new Error('Essa conta Microsoft não tem o Minecraft: Java Edition.');
  }
  return upsert({
    id: `ms:${profile.id}`,
    type: 'microsoft',
    name: profile.name,
    uuid: profile.id,
    refresh: encrypt(xbox.save()),
  });
}

function loginOffline(rawName) {
  const name = String(rawName || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
    throw new Error('O nick deve ter de 3 a 16 caracteres: letras, números ou _.');
  }
  // UUID offline padrão do Minecraft: MD5 de "OfflinePlayer:<nick>" (versão 3)
  const hash = crypto.createHash('md5').update(`OfflinePlayer:${name}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return upsert({ id: `off:${name.toLowerCase()}`, type: 'offline', name, uuid });
}

function list() {
  return publicView(load());
}

function select(id) {
  const data = load();
  if (data.list.some((a) => a.id === id)) data.selected = id;
  save(data);
  return publicView(data);
}

function remove(id) {
  const data = load();
  data.list = data.list.filter((a) => a.id !== id);
  if (data.selected === id) data.selected = data.list[0] ? data.list[0].id : null;
  save(data);
  return publicView(data);
}

// Gera o objeto "authorization" que o minecraft-launcher-core espera
async function getAuthorization() {
  const data = load();
  const acc = data.list.find((a) => a.id === data.selected);
  if (!acc) throw new Error('Escolha ou adicione uma conta primeiro.');

  if (acc.type === 'offline') {
    const auth = await Authenticator.getAuth(acc.name);
    auth.uuid = acc.uuid.replace(/-/g, '');
    return auth;
  }

  const { Auth } = await msmc();
  const auth = new Auth('select_account');
  let xbox;
  try {
    xbox = await auth.refresh(decrypt(acc.refresh));
  } catch (e) {
    throw new Error('Sua sessão Microsoft expirou. Remova a conta e entre novamente.');
  }
  const mc = await xbox.getMinecraft();
  acc.refresh = encrypt(xbox.save());
  if (mc.profile && mc.profile.name) acc.name = mc.profile.name;
  save(data);
  return mc.mclc();
}

module.exports = { loginMicrosoft, loginOffline, list, select, remove, getAuthorization };
