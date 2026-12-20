const api = window.launcher;
const $ = (id) => document.getElementById(id);

const state = {
  accounts: { selected: null, list: [] },
  busy: false,
  running: false,
  address: '',
  totalMemMB: 8192,
};

// ---------- cena 3D: pausa enquanto o jogo está aberto ----------
function syncScene() {
  if (window.cobbleScene) window.cobbleScene.setActive(!state.running);
}
window.addEventListener('scene-ready', syncScene);

// ---------- barra de jogar ----------
function showBlock(which) {
  $('server-block').classList.toggle('hidden', which !== 'server');
  $('launch-block').classList.toggle('hidden', which !== 'launch');
  $('error-block').classList.toggle('hidden', which !== 'error');
}

function showError(msg) {
  if (!msg) return showBlock('server');
  $('error').textContent = msg;
  showBlock('error');
}

function setStatus(text, current, total) {
  if (text) {
    $('status').textContent = text;
    showBlock('launch');
  }
  const show = total > 0;
  $('progress').classList.toggle('hidden', !show);
  if (show) $('progress-bar').style.width = `${Math.min(100, (current / total) * 100)}%`;
}

function selectedAccount() {
  return state.accounts.list.find((a) => a.id === state.accounts.selected);
}

function refreshPlayButton() {
  const btn = $('btn-play');
  btn.disabled = state.busy || state.running;
  $('play-label').textContent = state.running
    ? 'Jogando'
    : state.busy
      ? 'Abrindo…'
      : selectedAccount()
        ? 'Jogar'
        : 'Entrar para jogar';
}

// ---------- contas ----------
function avatarFor(acc, small) {
  if (acc.type === 'microsoft') {
    const img = document.createElement('img');
    img.src = `https://mc-heads.net/avatar/${acc.uuid}/${small ? 24 : 34}`;
    img.alt = '';
    return img;
  }
  const div = document.createElement('div');
  div.className = 'avatar';
  div.textContent = acc.name[0].toUpperCase();
  return div;
}

function renderAccountButton() {
  const acc = selectedAccount();
  const av = $('account-avatar');
  av.innerHTML = '';
  av.className = 'mini-avatar';
  if (acc) {
    if (acc.type === 'microsoft') av.appendChild(avatarFor(acc, true));
    else {
      av.classList.add('offline');
      av.textContent = acc.name[0].toUpperCase();
    }
    $('account-name').textContent = acc.name;
  } else {
    av.innerHTML = '<svg viewBox="0 0 24 24" class="sym"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" /></svg>';
    $('account-name').textContent = 'Entrar';
  }
}

function renderAccounts() {
  const ul = $('accounts');
  ul.innerHTML = '';
  $('no-accounts').classList.toggle('hidden', state.accounts.list.length > 0);
  for (const acc of state.accounts.list) {
    const li = document.createElement('li');
    if (acc.id === state.accounts.selected) li.classList.add('selected');

    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = acc.name;
    const type = document.createElement('div');
    type.className = 'type';
    type.textContent = acc.type === 'microsoft' ? 'Conta Microsoft' : 'Nick (offline)';
    meta.append(name, type);

    const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    check.setAttribute('viewBox', '0 0 24 24');
    check.classList.add('check');
    check.innerHTML = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';

    const rm = document.createElement('button');
    rm.className = 'remove';
    rm.title = 'Remover conta';
    rm.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    rm.addEventListener('click', async (e) => {
      e.stopPropagation();
      const r = await api.accounts.remove(acc.id);
      if (r.ok) setAccounts(r.data);
    });

    li.append(avatarFor(acc), meta, check, rm);
    li.addEventListener('click', async () => {
      const r = await api.accounts.select(acc.id);
      if (r.ok) {
        setAccounts(r.data);
        togglePopover(false);
      }
    });
    ul.appendChild(li);
  }
}

function setAccounts(data) {
  state.accounts = data;
  renderAccounts();
  renderAccountButton();
  refreshPlayButton();
}

function togglePopover(force) {
  const pop = $('account-pop');
  const open = force !== undefined ? force : pop.classList.contains('hidden');
  pop.classList.toggle('hidden', !open);
  $('account-btn').classList.toggle('open', open);
  if (open && !state.accounts.list.length) setTimeout(() => $('nick').focus(), 50);
}

$('account-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  togglePopover();
});
$('account-pop').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => togglePopover(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    togglePopover(false);
    toggleSheet(false);
  }
});

$('btn-ms').addEventListener('click', async () => {
  $('ms-error').classList.add('hidden');
  $('btn-ms').disabled = true;
  const r = await api.accounts.microsoft();
  $('btn-ms').disabled = false;
  if (r.ok) {
    setAccounts(r.data);
    togglePopover(false);
  } else {
    $('ms-error').textContent = r.error;
    $('ms-error').classList.remove('hidden');
  }
});

$('offline-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await api.accounts.offline($('nick').value);
  if (r.ok) {
    setAccounts(r.data);
    $('nick').value = '';
    $('nick-error').classList.add('hidden');
    togglePopover(false);
  } else {
    $('nick-error').textContent = r.error;
    $('nick-error').classList.remove('hidden');
  }
});

// ---------- status do servidor ----------
function renderServerStatus(s) {
  const chip = $('server-chip');
  const dot = $('big-dot');
  chip.classList.remove('checking', 'online', 'offline');
  dot.className = 'big-dot';
  const heads = $('heads');
  heads.innerHTML = '';

  if (!s || !s.online) {
    chip.classList.add('offline');
    dot.classList.add('offline');
    $('server-chip-text').textContent = 'Servidor offline';
    $('players-text').textContent = '';
    $('players-label').textContent = 'Servidor offline no momento';
    $('server-line2').textContent = state.address;
    return;
  }

  const { online, max, sample } = s.players;
  chip.classList.add('online');
  dot.classList.add('online');
  $('server-chip-text').textContent = `${online} de ${max} online`;
  $('players-text').textContent = `${online}/${max}`;
  $('players-label').textContent =
    online === 0 ? 'ninguém online. Seja o primeiro!' : online === 1 ? 'jogador online' : 'jogadores online';

  const line2 = $('server-line2');
  line2.textContent = `${state.address} · `;
  const ping = document.createElement('span');
  ping.className = s.latency < 80 ? 'good' : s.latency < 180 ? 'mid' : 'bad';
  ping.textContent = `${s.latency} ms`;
  line2.appendChild(ping);

  const shown = sample.slice(0, 5);
  for (const name of shown) {
    const img = document.createElement('img');
    img.src = `https://mc-heads.net/avatar/${encodeURIComponent(name)}/28`;
    img.title = name;
    img.alt = name;
    heads.appendChild(img);
  }
  const rest = online - shown.length;
  if (shown.length && rest > 0) {
    const more = document.createElement('span');
    more.className = 'more';
    more.textContent = `+${rest}`;
    heads.appendChild(more);
  }
}
api.onServerStatus((s) => {
  if (!state.busy) renderServerStatus(s);
});

// ---------- novidades (cartões com inclinação 3D) ----------
function tilt(card) {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(700px) rotateY(${x * 10}deg) rotateX(${-y * 10}deg) translateY(-4px) scale(1.02)`;
  });
  card.addEventListener('pointerleave', () => {
    card.style.transform = '';
  });
}

async function loadNews() {
  const track = $('news-track');
  const r = await api.news();
  track.innerHTML = '';
  const items = r.ok ? r.data.items : [];
  if (!items.length) {
    const p = document.createElement('p');
    p.className = 'news-empty';
    p.textContent = 'Nenhuma novidade por enquanto.';
    track.appendChild(p);
    return;
  }
  items.forEach((n, i) => {
    const card = document.createElement('article');
    card.className = 'news-card';
    card.style.animation = `rise .7s var(--ease) both ${0.35 + i * 0.08}s`;
    const meta = document.createElement('div');
    meta.className = 'news-meta';
    if (n.tag) {
      const tag = document.createElement('span');
      tag.className = `tag ${n.tag.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`;
      tag.textContent = n.tag;
      meta.appendChild(tag);
    }
    if (n.date) {
      const date = document.createElement('span');
      const d = new Date(`${n.date}T12:00:00`);
      date.textContent = isNaN(d) ? n.date : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
      meta.appendChild(date);
    }
    const title = document.createElement('h3');
    title.className = 'news-title';
    title.textContent = n.title;
    card.append(meta, title);
    if (n.body) {
      const body = document.createElement('p');
      body.className = 'news-body';
      body.textContent = n.body;
      card.appendChild(body);
    }
    if (n.url) {
      card.classList.add('link');
      card.addEventListener('click', () => api.openExternal(n.url));
    }
    tilt(card);
    track.appendChild(card);
  });
}
$('news-prev').addEventListener('click', () => $('news-track').scrollBy({ left: -314 }));
$('news-next').addEventListener('click', () => $('news-track').scrollBy({ left: 314 }));

// ---------- ajustes ----------
function toggleSheet(open) {
  $('sheet').classList.toggle('hidden', !open);
}
$('btn-settings').addEventListener('click', () => toggleSheet(true));
$('sheet-close').addEventListener('click', () => toggleSheet(false));
$('sheet').addEventListener('click', (e) => {
  if (e.target === $('sheet')) toggleSheet(false);
});
$('error-log').addEventListener('click', () => toggleSheet(true));

function setRam(mb) {
  const el = $('ram');
  el.value = mb;
  el.style.setProperty('--fill', `${((mb - el.min) / (el.max - el.min)) * 100}%`);
  $('ram-value').textContent = `${(mb / 1024).toFixed(1).replace('.0', '')} GB`;
}

function setupRam(savedMB) {
  const el = $('ram');
  const totalGB = state.totalMemMB / 1024;
  // deixa pelo menos 2 GB para o sistema
  const max = Math.max(2048, Math.min(16384, Math.floor((state.totalMemMB - 2048) / 512) * 512));
  el.max = max;
  const recommended = totalGB >= 16 ? '6 GB' : totalGB >= 12 ? '5 GB' : totalGB >= 8 ? '4 GB' : '3 GB';
  $('ram-hint').textContent = `Seu PC tem ${Math.round(totalGB)} GB. Recomendado para Cobblemon: ${recommended}.`;
  setRam(Math.min(savedMB, max));
}
$('ram').addEventListener('input', (e) => setRam(Number(e.target.value)));
$('ram').addEventListener('change', (e) => api.saveSettings({ ramMB: Number(e.target.value) }));
$('btn-mods').addEventListener('click', () => api.openMods());
$('btn-dir').addEventListener('click', () => api.openGameDir());
$('btn-discord').addEventListener('click', () => api.openDiscord());

// ---------- botão Atualizar ----------
// Procura versão nova do launcher; se não tiver, já baixa os mods que mudaram no servidor.
// Quando o launcher novo está baixado, o botão fica verde: clicar reinicia e instala.
const upd = { ready: null, busy: false, timer: null };
function setUpdate(text, mode) {
  clearTimeout(upd.timer);
  $("update-label").textContent = text;
  $("btn-update").classList.toggle("busy", mode === "busy");
  $("btn-update").classList.toggle("ready", mode === "ready");
}
function showLauncherUpdate(u) {
  if (!u) return;
  upd.ready = u;
  setUpdate(`Versão ${u.version} pronta · Reiniciar`, "ready");
}
api.onLauncherUpdate(showLauncherUpdate);
api.launcherUpdate().then((r) => r.ok && showLauncherUpdate(r.data));
api.onUpdateProgress((p) => {
  if (upd.busy) setUpdate(String(p.text).replace(/ do (modpack|servidor)/, ""), "busy");
});
$("btn-update").addEventListener("click", async () => {
  if (upd.busy) return;
  if (upd.ready) {
    const r = await api.installUpdate();
    if (!r.ok) showError(r.error);
    return;
  }
  upd.busy = true;
  setUpdate("Procurando...", "busy");
  const r = await api.checkUpdates();
  upd.busy = false;
  if (!r.ok) {
    setUpdate("Atualizar");
    showError(r.error);
    return;
  }
  if (r.data.launcher === "ready") return showLauncherUpdate({ version: r.data.version });
  const m = r.data.mods || {};
  const changes = (m.updated || 0) + (m.removed || 0);
  setUpdate(m.offline ? "Sem internet" : changes ? `Mods atualizados (${changes})` : "Tudo atualizado ✓");
  upd.timer = setTimeout(() => setUpdate("Atualizar"), 4000);
});

// ---------- jogar ----------
$('btn-play').addEventListener('click', async (e) => {
  if (!selectedAccount()) {
    e.stopPropagation();
    togglePopover(true);
    return;
  }
  state.busy = true;
  refreshPlayButton();
  setStatus('Preparando…');
  const r = await api.launch();
  state.busy = false;
  if (r.ok) {
    state.running = true;
    setStatus('Jogo aberto. Divirta-se!');
    syncScene();
  } else {
    $('progress').classList.add('hidden');
    showError(r.error);
  }
  refreshPlayButton();
});

api.onStatus((s) => setStatus(s.text, s.current, s.total));
api.onClosed((code) => {
  state.running = false;
  syncScene();
  refreshPlayButton();
  $('progress').classList.add('hidden');
  if (code && code !== 0) showError(`O jogo fechou com erro (código ${code}).`);
  else showBlock('server');
  api.serverStatus().then((r) => r.ok && renderServerStatus(r.data));
});

const logEl = $('log');
let logStarted = false;
api.onLog((line) => {
  if (!logStarted) {
    logEl.textContent = '';
    logStarted = true;
  }
  logEl.textContent += line.endsWith('\n') ? line : line + '\n';
  if (logEl.textContent.length > 200000) logEl.textContent = logEl.textContent.slice(-150000);
  logEl.scrollTop = logEl.scrollHeight;
});

// ---------- início ----------
async function init() {
  const info = await api.info();
  if (info.ok) {
    const d = info.data;
    document.body.classList.add(`platform-${d.platform}`);
    $('launcher-name').textContent = d.server.name || d.launcherName;
    $('brand-name').textContent = d.launcherName;
    document.title = d.launcherName;
    $('tagline').textContent = d.tagline || '';
    $('version-chip').textContent = `Fabric ${d.minecraftVersion}`;
    $('about').textContent = `${d.launcherName} · Minecraft ${d.minecraftVersion} · Fabric · v${d.appVersion}`;
    state.address = d.server.address
      ? `${d.server.address}${d.server.port && d.server.port !== 25565 ? ':' + d.server.port : ''}`
      : '';
    state.totalMemMB = d.totalMemMB || 8192;
    if (d.discordInvite) $('btn-discord').classList.remove('hidden');
    setupRam(d.settings.ramMB);
    state.running = d.gameRunning;
    if (d.serverStatus) renderServerStatus(d.serverStatus);
    syncScene();
  }
  const acc = await api.accounts.list();
  if (acc.ok) setAccounts(acc.data);
  refreshPlayButton();
  loadNews();
}

init();
