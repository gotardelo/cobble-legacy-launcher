// Preparação e inicialização do jogo: Java 21, Fabric, mods e o próprio Minecraft.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { Client } = require('minecraft-launcher-core');
const { ensureServerListed } = require('./servers');

const FABRIC_META = 'https://meta.fabricmc.net/v2';

function platformInfo() {
  const osName = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
  const arch = { x64: 'x64', arm64: 'aarch64' }[process.arch] || 'x64';
  return { osName, arch };
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'cobble-legacy-launcher/1.0' } });
  if (!res.ok) throw new Error(`Falha ao acessar ${url} (HTTP ${res.status})`);
  return res.json();
}

// Baixa um arquivo com progresso. Grava em .part e renomeia no fim,
// para nunca deixar um arquivo quebrado no lugar do certo.
async function downloadFile(url, dest, onProgress) {
  const res = await fetch(url, { headers: { 'User-Agent': 'cobble-legacy-launcher/1.0' } });
  if (!res.ok) throw new Error(`Falha ao baixar ${url} (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let done = 0;
  try {
    for await (const chunk of res.body) {
      done += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (onProgress && total) onProgress(done, total);
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  await fsp.rename(tmp, dest);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
  });
}

async function findJavaBinary(dir) {
  const exe = process.platform === 'win32' ? 'javaw.exe' : 'java';
  const candidates = [path.join(dir, 'bin', exe), path.join(dir, 'Contents', 'Home', 'bin', exe)];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  if (!fs.existsSync(dir)) return null;
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const c of [path.join(dir, entry.name, 'bin', exe), path.join(dir, entry.name, 'Contents', 'Home', 'bin', exe)]) {
      if (fs.existsSync(c)) return c;
    }
  }
  return null;
}

// Minecraft 1.21.1 precisa de Java 21. Baixamos um JRE próprio (Eclipse Temurin)
// para o jogador não precisar instalar nada.
async function ensureJava(root, status) {
  const javaDir = path.join(root, 'runtime', 'java21');
  const existing = await findJavaBinary(javaDir);
  if (existing) return existing;

  const { osName, arch } = platformInfo();
  const url = `https://api.adoptium.net/v3/binary/latest/21/ga/${osName}/${arch}/jre/hotspot/normal/eclipse`;
  const archive = path.join(root, 'runtime', osName === 'windows' ? 'java21.zip' : 'java21.tar.gz');

  status({ stage: 'java', text: 'Baixando Java 21...' });
  await downloadFile(url, archive, (d, t) => status({ stage: 'java', text: 'Baixando Java 21...', current: d, total: t }));

  status({ stage: 'java', text: 'Instalando Java 21...' });
  await fsp.rm(javaDir, { recursive: true, force: true });
  await fsp.mkdir(javaDir, { recursive: true });
  // O tar do Windows 10+ (bsdtar) também extrai .zip
  await run('tar', ['-xf', archive, '-C', javaDir]);
  await fsp.rm(archive, { force: true });

  const bin = await findJavaBinary(javaDir);
  if (!bin) throw new Error('Java foi baixado, mas o executável não foi encontrado.');
  if (process.platform !== 'win32') await fsp.chmod(bin, 0o755);
  return bin;
}

// Instala o perfil do Fabric na pasta versions/ do jogo (mesmo formato do instalador oficial).
async function ensureFabric(root, mcVersion, loaderPref, status) {
  status({ stage: 'fabric', text: 'Verificando Fabric...' });
  let loader = loaderPref;
  if (!loader || loader === 'latest') {
    const loaders = await fetchJson(`${FABRIC_META}/versions/loader/${mcVersion}`);
    const stable = loaders.find((l) => l.loader.stable) || loaders[0];
    if (!stable) throw new Error(`Nenhum Fabric Loader disponível para ${mcVersion}.`);
    loader = stable.loader.version;
  }
  const id = `fabric-loader-${loader}-${mcVersion}`;
  const jsonPath = path.join(root, 'versions', id, `${id}.json`);
  if (!fs.existsSync(jsonPath)) {
    status({ stage: 'fabric', text: `Instalando Fabric ${loader}...` });
    const profile = await fetchJson(`${FABRIC_META}/versions/loader/${mcVersion}/${loader}/profile/json`);
    await fsp.mkdir(path.dirname(jsonPath), { recursive: true });
    await fsp.writeFile(jsonPath, JSON.stringify(profile, null, 2));
  }
  return id;
}

// Baixa os mods listados em launcher.config.json que ainda não existem na pasta mods/.
async function ensureMods(root, mods, status) {
  const list = (mods || []).filter((m) => m && m.url && m.file);
  if (!list.length) return;
  const modsDir = path.join(root, 'mods');
  await fsp.mkdir(modsDir, { recursive: true });
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const dest = path.join(modsDir, path.basename(m.file));
    if (fs.existsSync(dest)) continue;
    status({ stage: 'mods', text: `Baixando mod ${m.file} (${i + 1}/${list.length})...` });
    await downloadFile(m.url, dest);
  }
}

function sha1File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')));
  });
}

// Liga os resource packs do servidor no options.txt, só na primeira vez que cada um aparece
// (se o jogador desligar depois, o launcher respeita).
async function enablePacks(root, names, alreadyEnabled) {
  const fresh = names.filter((n) => !alreadyEnabled.includes(n));
  if (!fresh.length) return alreadyEnabled;
  const opt = path.join(root, 'options.txt');
  let lines = [];
  try {
    lines = (await fsp.readFile(opt, 'utf8')).split(/\r?\n/).filter((l) => l !== '');
  } catch {
    // primeira vez: o jogo completa o resto do arquivo sozinho
  }
  const idx = lines.findIndex((l) => l.startsWith('resourcePacks:'));
  let list = ['vanilla', 'fabric'];
  if (idx >= 0) {
    try {
      list = JSON.parse(lines[idx].slice('resourcePacks:'.length));
    } catch {
      // linha estranha: recomeça com o padrão
    }
  }
  for (const n of fresh) if (!list.includes(`file/${n}`)) list.push(`file/${n}`);
  const line = `resourcePacks:${JSON.stringify(list)}`;
  if (idx >= 0) lines[idx] = line;
  else lines.push(line);
  await fsp.writeFile(opt, lines.join('\n') + '\n');
  return [...alreadyEnabled, ...fresh];
}

// Pega a lista do modpack: primeiro a online (sempre a mais nova); sem internet, a última que baixou;
// rodando pelo código sem lista online, a da pasta modpack/ do projeto.
async function loadManifest(root, source, log) {
  const cacheFile = path.join(root, '.launcher-modpack-manifest.json');
  const valid = (m) => m && Array.isArray(m.files);
  if (source.url) {
    try {
      const res = await fetch(`${source.url}?t=${Date.now()}`, {
        headers: { 'User-Agent': 'cobble-legacy-launcher/1.1', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const manifest = await res.json();
      if (!valid(manifest)) throw new Error('lista inválida');
      await fsp.writeFile(cacheFile, JSON.stringify(manifest));
      return { manifest, origin: 'online' };
    } catch (e) {
      if (log) log(`[launcher] Não consegui baixar a lista de mods do servidor (${e.message}).`);
    }
  }
  try {
    const manifest = JSON.parse(await fsp.readFile(cacheFile, 'utf8'));
    if (valid(manifest)) return { manifest, origin: 'cache' };
  } catch {
    // sem lista salva
  }
  const local = source.packDir && path.join(source.packDir, 'manifest.json');
  if (local && fs.existsSync(local)) return { manifest: JSON.parse(await fsp.readFile(local, 'utf8')), origin: 'local' };
  return null;
}

// Baixa (ou copia, no modo local) um arquivo do pack e confere a impressão digital antes de pôr no lugar.
async function fetchPackFile(f, dest, origin, packDir, onBytes) {
  const tmp = `${dest}.download`;
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let counted = 0;
    try {
      if (origin !== 'local' && f.url) {
        await downloadFile(f.url, tmp, (d) => {
          onBytes(d - counted);
          counted = d;
        });
      } else {
        await fsp.copyFile(path.join(packDir, f.src || f.path), tmp);
        onBytes(f.size);
        counted = f.size;
      }
      if ((await sha1File(tmp)) !== f.sha1) throw new Error('arquivo veio corrompido');
      await fsp.rm(dest, { force: true });
      await fsp.rename(tmp, dest);
      return;
    } catch (e) {
      lastErr = e;
      onBytes(-counted);
      await fsp.rm(tmp, { force: true }).catch(() => {});
      await fsp.rm(`${tmp}.part`, { force: true }).catch(() => {});
    }
  }
  throw new Error(`Não consegui baixar ${path.basename(f.path)}: ${lastErr.message}`);
}

// Deixa a pasta do jogo igual ao modpack do servidor (lista online, atualizada pelo "Publicar modpack").
// - instala o que falta ou mudou; remove o que o launcher instalou antes e saiu do pack;
// - nunca apaga mods que o próprio jogador colocou;
// - configs (config/) só são trocadas quando o pack muda, para não desfazer ajustes do jogador;
// - arquivos "once" (options.txt padrão) só entram se o jogador ainda não tiver.
async function ensureModpack(root, source, status, log) {
  const src = typeof source === 'string' ? { packDir: source } : source || {};
  await fsp.mkdir(root, { recursive: true });
  const stateFile = path.join(root, '.launcher-modpack.json');
  let state = {};
  try {
    state = JSON.parse(await fsp.readFile(stateFile, 'utf8'));
  } catch {
    state = {};
  }
  const installed = state.files || {};

  status({ stage: 'mods', text: 'Procurando atualizações do modpack...' });
  const got = await loadManifest(root, src, log);
  if (!got) {
    if (Object.keys(installed).length) return { offline: true, updated: 0, removed: 0 }; // sem internet: joga com o que já tem
    throw new Error('Não consegui baixar os mods do servidor. Verifique sua internet e tente de novo.');
  }
  const { manifest, origin } = got;

  // 1) confere o que já está certo
  status({ stage: 'mods', text: 'Verificando mods do servidor...' });
  const wanted = new Set();
  const todo = [];
  let removed = 0;
  for (const f of manifest.files) {
    const rel = String(f.path || '').replace(/\\/g, '/');
    if (!rel || rel.split('/').includes('..') || path.isAbsolute(rel) || !/^[0-9a-f]{40}$/.test(f.sha1)) continue;
    if (f.url && !/^https:\/\//.test(f.url)) continue;
    const dest = path.join(root, rel);
    const once = f.mode === 'once';
    if (!once) wanted.add(rel);
    const prev = installed[rel];
    let ok = false;
    try {
      const st = await fsp.stat(dest);
      if (once) ok = true;
      else if (rel.startsWith('config/')) ok = !!prev && prev.sha1 === f.sha1;
      else if (st.size === f.size) {
        ok = prev && prev.sha1 === f.sha1 && prev.mtimeMs === st.mtimeMs ? true : (await sha1File(dest)) === f.sha1;
      }
    } catch {
      ok = false;
    }
    if (ok) {
      if (!once) installed[rel] = { sha1: f.sha1, size: f.size, mtimeMs: (await fsp.stat(dest)).mtimeMs };
    } else {
      todo.push({ f: { ...f, path: rel }, dest, once });
    }
  }

  // 2) baixa o que falta (4 de cada vez), com progresso em bytes
  if (todo.length) {
    const totalBytes = todo.reduce((s, t) => s + (t.f.size || 0), 0);
    let doneBytes = 0;
    let doneFiles = 0;
    let lastPaint = 0;
    const paint = (force) => {
      const now = Date.now();
      if (!force && now - lastPaint < 150) return;
      lastPaint = now;
      const mb = (b) => (b / 1048576).toFixed(0);
      status({
        stage: 'mods',
        text: `Atualizando mods do servidor (${doneFiles}/${todo.length}) · ${mb(doneBytes)} de ${mb(totalBytes)} MB`,
        current: doneBytes,
        total: totalBytes,
      });
    };
    paint(true);
    const queue = [...todo];
    const worker = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        await fetchPackFile(t.f, t.dest, origin, src.packDir, (delta) => {
          doneBytes += delta;
          paint();
        });
        doneFiles += 1;
        if (!t.once) installed[t.f.path] = { sha1: t.f.sha1, size: t.f.size, mtimeMs: (await fsp.stat(t.dest)).mtimeMs };
        if (log) log(`[launcher] Atualizado: ${t.f.path}`);
        paint(true);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(4, todo.length) }, worker));
    } finally {
      await fsp.writeFile(stateFile, JSON.stringify({ ...state, files: installed }, null, 1));
    }
  }

  // 3) remove o que o launcher tinha instalado e saiu do pack
  for (const rel of Object.keys(installed)) {
    if (!wanted.has(rel)) {
      await fsp.rm(path.join(root, rel), { force: true });
      delete installed[rel];
      removed += 1;
      if (log) log(`[launcher] Removido (saiu do pack): ${rel}`);
    }
  }

  const packNames = [...new Set([...wanted].filter((p) => p.startsWith('resourcepacks/')).map((p) => p.split('/')[1]))];
  const enabledPacks = await enablePacks(root, packNames, state.enabledPacks || []);
  await fsp.writeFile(stateFile, JSON.stringify({ files: installed, enabledPacks }, null, 1));
  return { offline: origin === "cache", updated: todo.length, removed };
}

async function launchGame({ root, config, settings, authorization, packDir, status, log, onClose }) {
  await fsp.mkdir(root, { recursive: true });
  const javaPath = await ensureJava(root, status);
  const fabricId = await ensureFabric(root, config.minecraftVersion, config.fabricLoader, status);
  await ensureModpack(root, { url: config.modpackUrl, packDir }, status, log);
  await ensureMods(root, config.mods, status);
  try {
    await ensureServerListed(root, config.server);
  } catch (e) {
    if (log) log(`[launcher] Não consegui salvar o servidor na lista do Multijogador: ${e.message}`);
  }

  const ramMB = Math.max(1024, Number(settings.ramMB) || config.defaultRamMB || 4096);
  const opts = {
    authorization,
    root,
    javaPath,
    version: { number: config.minecraftVersion, type: 'release', custom: fabricId },
    memory: { max: `${ramMB}M`, min: '1024M' },
    overrides: { detached: false },
  };
  if (config.server && config.server.autoJoin && config.server.address) {
    opts.quickPlay = { type: 'multiplayer', identifier: `${config.server.address}:${config.server.port || 25565}` };
  }

  const launcher = new Client();
  launcher.on('progress', (p) =>
    status({ stage: 'download', text: `Baixando ${p.type}...`, current: p.task, total: p.total })
  );
  launcher.on('debug', (d) => log(String(d)));
  launcher.on('data', (d) => {
    const line = String(d);
    log(line);
    if (/Setting user:|Loading Minecraft|Backend library/i.test(line)) status({ stage: 'running', text: 'Jogo aberto!' });
  });
  launcher.on('close', (code) => onClose(code));

  status({ stage: 'download', text: 'Verificando arquivos do jogo...' });
  const proc = await launcher.launch(opts);
  if (!proc) throw new Error('Não foi possível iniciar o jogo. Veja o log para detalhes.');
  status({ stage: 'starting', text: 'Iniciando Minecraft...' });
  return proc;
}

function defaultRoot(config) {
  const base = process.platform === 'win32'
    ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
    : process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : os.homedir();
  return path.join(base, config.gameFolder || '.cobble-legacy');
}

module.exports = { launchGame, defaultRoot, ensureModpack };
