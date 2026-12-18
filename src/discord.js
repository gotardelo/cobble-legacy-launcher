// Status no perfil do Discord ("Rich Presence"): mostra que a pessoa está no launcher
// ou jogando no Cobble Legacy. Só funciona se o Discord do PC estiver aberto e se
// discord.clientId estiver preenchido em launcher.config.json. Falhas são ignoradas.
let client = null;
let ready = false;
let pending = null;
let started = false;

async function start(clientId) {
  if (started || !clientId) return;
  started = true;
  try {
    const mod = await import('@xhayper/discord-rpc');
    const { Client } = mod.Client ? mod : mod.default;
    client = new Client({ clientId: String(clientId), transport: { type: 'ipc' } });
    client.on('ready', () => {
      ready = true;
      if (pending) apply(pending);
    });
    client.on('disconnected', () => {
      ready = false;
    });
    await client.login();
  } catch {
    // Discord fechado ou não instalado: tenta de novo daqui a 1 minuto
    started = false;
    client = null;
    setTimeout(() => start(clientId), 60000).unref();
  }
}

function apply(activity) {
  if (!client || !ready) return;
  client.user?.setActivity(activity).catch(() => {});
}

// state: { playing, serverName, players, inviteUrl, startedAt }
function update(state) {
  const activity = {
    details: state.playing ? `Jogando ${state.serverName}` : `No launcher do ${state.serverName}`,
    state: state.players ? `${state.players.online}/${state.players.max} jogadores online` : 'Cobblemon · Fabric 1.21.1',
    largeImageKey: 'logo',
    largeImageText: state.serverName,
    instance: false,
  };
  if (state.playing && state.startedAt) activity.startTimestamp = state.startedAt;
  if (state.inviteUrl) activity.buttons = [{ label: 'Entrar no Discord', url: state.inviteUrl }];
  pending = activity;
  apply(activity);
}

async function stop() {
  try {
    if (client) await client.destroy();
  } catch {
    // ignora
  }
}

module.exports = { start, update, stop };
