const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const accounts = require('./accounts');
const { launchGame, defaultRoot, ensureModpack } = require('./game');
const { pingServer } = require('./status');
const { getNews } = require('./news');
const discord = require('./discord');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'launcher.config.json'), 'utf8'));
const root = defaultRoot(config);
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const discordCfg = config.discord || {};
// modpack: no instalador fica em resources/modpack; rodando pelo código, na pasta do projeto
const packDir = () => (app.isPackaged ? path.join(process.resourcesPath, 'modpack') : path.join(__dirname, '..', 'modpack'));

let win = null;
let gameRunning = false;
let gameStartedAt = null;
let lastStatus = null;

function loadSettings() {
  try {
    return { ramMB: config.defaultRamMB, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    return { ramMB: config.defaultRamMB };
  }
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function isSafeUrl(url) {
  return typeof url === 'string' && /^https:\/\//i.test(url);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 940,
    minHeight: 640,
    title: config.launcherName,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: '#0b0d10',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 30, y: 30 } }
      : { titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 40 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Links externos abrem no navegador, nunca dentro do launcher
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// ---------- status do servidor (a cada 30 s) ----------
async function refreshStatus() {
  const s = config.server || {};
  if (!s.address) return null;
  lastStatus = await pingServer(s.address, Number(s.port) || 25565);
  send('server:status', lastStatus);
  updatePresence();
  return lastStatus;
}

function updatePresence() {
  discord.update({
    playing: gameRunning,
    serverName: config.server.name || config.launcherName,
    players: lastStatus && lastStatus.online ? lastStatus.players : null,
    inviteUrl: isSafeUrl(discordCfg.inviteUrl) ? discordCfg.inviteUrl : null,
    startedAt: gameStartedAt,
  });
}

// Retorna { ok, data } ou { ok:false, error } para a interface mostrar a mensagem
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      console.error(`[${channel}]`, err);
      return { ok: false, error: friendlyError(err) };
    }
  });
}

function friendlyError(err) {
  const msg = (err && (err.message || err.ts || String(err))) || 'Erro desconhecido';
  if (/error\.gui\.closed|gui\.closed/i.test(msg)) return 'Login cancelado.';
  if (/NOT_OWNED|doesn't own|does not own/i.test(msg)) return 'Essa conta Microsoft não tem o Minecraft: Java Edition.';
  if (/ENOTFOUND|ECONNREFUSED|fetch failed/i.test(msg)) return 'Sem conexão com a internet (ou o serviço está fora do ar).';
  return msg;
}

handle('info', () => ({
  launcherName: config.launcherName,
  tagline: config.tagline,
  banner: config.banner,
  server: config.server,
  minecraftVersion: config.minecraftVersion,
  discordInvite: isSafeUrl(discordCfg.inviteUrl) ? discordCfg.inviteUrl : null,
  gameDir: root,
  platform: process.platform,
  totalMemMB: Math.floor(os.totalmem() / 1048576),
  appVersion: app.getVersion(),
  settings: loadSettings(),
  gameRunning,
  serverStatus: lastStatus,
}));
handle('server:status', () => refreshStatus());
handle('news:get', () => getNews(config.newsUrl));
handle('open:external', (url) => {
  if (!isSafeUrl(url)) throw new Error('Link inválido.');
  return shell.openExternal(url);
});
handle('open:discord', () => {
  if (!isSafeUrl(discordCfg.inviteUrl)) throw new Error('Link do Discord não configurado.');
  return shell.openExternal(discordCfg.inviteUrl);
});
handle('accounts:list', () => accounts.list());
handle('accounts:microsoft', () => accounts.loginMicrosoft());
handle('accounts:offline', (name) => accounts.loginOffline(name));
handle('accounts:select', (id) => accounts.select(id));
handle('accounts:remove', (id) => accounts.remove(id));
handle('settings:save', (s) => {
  const merged = { ...loadSettings(), ...s };
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(merged, null, 2));
  return merged;
});
handle('open:gameDir', async () => {
  fs.mkdirSync(root, { recursive: true });
  await shell.openPath(root);
});
handle('open:mods', async () => {
  const dir = path.join(root, 'mods');
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
});

handle('game:launch', async () => {
  if (gameRunning) throw new Error('O jogo já está aberto.');
  if (syncing) throw new Error('Aguarde a atualização terminar.');
  gameRunning = true;
  try {
    send('game:status', { stage: 'auth', text: 'Verificando conta...' });
    const authorization = await accounts.getAuthorization();
    await launchGame({
      root,
      config,
      settings: loadSettings(),
      authorization,
      packDir: packDir(),
      status: (s) => send('game:status', s),
      log: (line) => send('game:log', line),
      onClose: (code) => {
        gameRunning = false;
        gameStartedAt = null;
        updatePresence();
        send('game:closed', code);
      },
    });
    gameStartedAt = Date.now();
    updatePresence();
  } catch (err) {
    gameRunning = false;
    throw err;
  }
});

// ---------- atualização do próprio launcher ----------
// Procura versão nova no GitHub ao abrir e a cada 2 h; baixa em segundo plano e avisa na tela.
// Se o jogador não clicar em "Reiniciar", instala sozinho quando ele fechar o launcher.
let updater = null;
let updateReady = null;
function setupAutoUpdate() {
  if (!app.isPackaged) return;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch {
    return;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-downloaded', (info) => {
    updateReady = { version: info.version };
    send('launcher:update', updateReady);
  });
  updater.on('download-progress', (p) => send('update:progress', { text: `Baixando launcher novo · ${Math.round(p.percent)}%` }));
  updater.on('error', () => {});
  const check = () => updater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 2 * 60 * 60 * 1000);
}
handle('launcher:update', () => updateReady);
handle('launcher:installUpdate', () => {
  if (!updater || !updateReady) throw new Error('Nenhuma atualização pronta.');
  if (gameRunning) throw new Error('Feche o Minecraft antes de atualizar o launcher.');
  setImmediate(() => updater.quitAndInstall(true, true));
});

// Botão "Atualizar": procura versão nova do launcher e, se não tiver, já atualiza os mods do servidor.
let syncing = false;
handle('launcher:checkNow', async () => {
  if (updateReady) return { launcher: 'ready', version: updateReady.version };
  if (gameRunning) throw new Error('Feche o Minecraft antes de atualizar.');
  if (syncing) throw new Error('Já estou atualizando, aguarde.');
  syncing = true;
  try {
    if (updater) {
      send('update:progress', { text: 'Procurando versão nova...' });
      const r = await updater.checkForUpdates().catch(() => null);
      if (r && r.isUpdateAvailable) {
        await r.downloadPromise;
        return { launcher: 'ready', version: r.updateInfo.version };
      }
    }
    const mods = await ensureModpack(
      root,
      { url: config.modpackUrl, packDir: packDir() },
      (s) => send('update:progress', { text: s.text }),
      (line) => send('game:log', line)
    );
    return { launcher: 'current', mods };
  } finally {
    syncing = false;
  }
});

app.whenReady().then(() => {
  createWindow();
  setupAutoUpdate();
  discord.start(discordCfg.clientId);
  refreshStatus();
  setInterval(refreshStatus, 30000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  discord.stop();
  if (process.platform !== 'darwin') app.quit();
});
