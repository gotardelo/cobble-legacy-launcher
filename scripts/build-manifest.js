// Gera a lista do modpack (modpack/manifest.json): cada arquivo com tamanho, "impressão digital" (sha1)
// e o endereço de onde o launcher dos jogadores baixa ele (Release "modpack" no GitHub).
//
// Pastas que entram:
//   modpack/mods, modpack/resourcepacks, modpack/shaderpacks  -> sempre iguais ao pack
//   modpack/config                                            -> trocadas só quando o pack muda o arquivo
//   modpack/defaults/options.txt                              -> configurações padrão, só para quem ainda não tem
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const projectDir = path.join(__dirname, '..');
const packDir = path.join(projectDir, 'modpack');
const config = JSON.parse(fs.readFileSync(path.join(projectDir, 'launcher.config.json'), 'utf8'));
const FOLDERS = ['mods', 'resourcepacks', 'shaderpacks', 'config'];

// .../releases/download/modpack/manifest.json -> .../releases/download/modpack/
const assetsBase = String(config.modpackUrl || '').replace(/[^/]*$/, '');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name.startsWith('.') ? [] : [full];
  });
}

// Nome do arquivo no GitHub: impressão digital + extensão (o GitHub estraga nomes com "+", espaço etc.).
function assetName(sha1, file) {
  const ext = path.extname(file).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return `${sha1}${ext}`;
}

function entry(full, destPath, mode) {
  const data = fs.readFileSync(full);
  const sha1 = crypto.createHash('sha1').update(data).digest('hex');
  const asset = assetName(sha1, full);
  const rel = path.relative(packDir, full).split(path.sep).join('/');
  return {
    path: destPath,
    ...(rel !== destPath ? { src: rel } : {}),
    size: data.length,
    sha1,
    ...(mode ? { mode } : {}),
    ...(assetsBase ? { url: assetsBase + asset } : {}),
    // só para o script de publicação (não vão para o manifest.json)
    _local: full,
    _asset: asset,
  };
}

function buildManifest() {
  const files = FOLDERS.flatMap((f) => walk(path.join(packDir, f))).map((full) =>
    entry(full, path.relative(packDir, full).split(path.sep).join('/'))
  );
  const defaultOptions = path.join(packDir, 'defaults', 'options.txt');
  if (fs.existsSync(defaultOptions)) files.push(entry(defaultOptions, 'options.txt', 'once'));
  const manifest = {
    generatedAt: new Date().toISOString(),
    files: files.map(({ _local, _asset, ...f }) => f),
  };
  return { manifest, files };
}

function writeManifest() {
  const result = buildManifest();
  fs.mkdirSync(packDir, { recursive: true });
  fs.writeFileSync(path.join(packDir, 'manifest.json'), JSON.stringify(result.manifest, null, 2));
  return result;
}

function summary(files) {
  const count = (prefix) => files.filter((f) => f.path.startsWith(prefix)).length;
  return `${count('mods/')} mods, ${count('resourcepacks/')} resource packs, ${count('shaderpacks/')} shaders, ${count('config/')} configs`;
}

if (require.main === module) {
  const { files } = writeManifest();
  console.log(`modpack: ${summary(files)}`);
}

module.exports = { buildManifest, writeManifest, summary, packDir };
