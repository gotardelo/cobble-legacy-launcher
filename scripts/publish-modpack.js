// Publica o modpack para os jogadores: sobe para a Release "modpack" do GitHub os arquivos novos,
// atualiza a lista (manifest.json) e apaga do GitHub o que saiu do pack.
// Na próxima vez que cada jogador clicar em Jogar, o launcher deixa o jogo dele igual ao pack.
//
// Uso: npm run modpack:publish   (ou dois cliques em "Publicar modpack.bat")
// Precisa do GitHub CLI logado (gh auth login).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { writeManifest, summary, packDir } = require('./build-manifest');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'launcher.config.json'), 'utf8'));
const m = String(config.modpackUrl || '').match(/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/manifest\.json$/);
if (!m) {
  console.error('launcher.config.json: "modpackUrl" precisa ser https://github.com/<dono>/<repo>/releases/download/<tag>/manifest.json');
  process.exit(1);
}
const [, repo, tag] = m;

const gh = (args, opts = {}) => execFileSync('gh', [...args, '--repo', repo], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts });

function remoteAssets() {
  try {
    return JSON.parse(gh(['release', 'view', tag, '--json', 'assets'])).assets.map((a) => a.name);
  } catch {
    return null;
  }
}

(async () => {
  const { files } = writeManifest();
  console.log(`Pack local: ${summary(files)}`);

  let assets = remoteAssets();
  if (!assets) {
    console.log(`Criando a Release "${tag}" no GitHub...`);
    gh(['release', 'create', tag, '--title', 'Modpack (arquivos baixados pelo launcher)', '--prerelease', '--latest=false',
      '--notes', 'Arquivos que o launcher baixa sozinho. Não precisa baixar nada daqui: use o instalador da versão mais nova.']);
    assets = [];
  }
  const have = new Set(assets);

  // 1) sobe o que falta (com o nome = impressão digital)
  const missing = [...new Map(files.filter((f) => !have.has(f._asset)).map((f) => [f._asset, f])).values()];
  if (missing.length) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modpack-'));
    try {
      for (let i = 0; i < missing.length; i += 8) {
        const batch = missing.slice(i, i + 8).map((f) => {
          const p = path.join(tmp, f._asset);
          fs.copyFileSync(f._local, p);
          return p;
        });
        missing.slice(i, i + 8).forEach((f) => console.log(`  enviando ${path.basename(f._local)}`));
        gh(['release', 'upload', tag, ...batch]);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  // 2) troca a lista: a partir daqui os jogadores já recebem o pack novo
  gh(['release', 'upload', tag, path.join(packDir, 'manifest.json'), '--clobber']);

  // 3) limpa do GitHub o que saiu do pack
  const keep = new Set([...files.map((f) => f._asset), 'manifest.json']);
  const stale = assets.filter((a) => !keep.has(a));
  for (const a of stale) gh(['release', 'delete-asset', tag, a, '--yes']);

  console.log(`\nPronto! ${missing.length} arquivo(s) enviado(s), ${stale.length} removido(s) do GitHub.`);
  console.log('Os jogadores recebem a atualização na próxima vez que clicarem em Jogar.');
})().catch((e) => {
  console.error('\nFalhou:', e.message);
  process.exit(1);
});
