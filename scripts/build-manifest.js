// Gera modpack/manifest.json: a lista de arquivos do pack com tamanho e "impressão digital" (sha1).
// Roda sozinho antes de "npm start" e "npm run dist".
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const packDir = path.join(__dirname, '..', 'modpack');
const FOLDERS = ['mods', 'resourcepacks', 'shaderpacks', 'config'];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name.startsWith('.') ? [] : [full];
  });
}

const files = FOLDERS.flatMap((f) => walk(path.join(packDir, f))).map((full) => {
  const data = fs.readFileSync(full);
  return {
    path: path.relative(packDir, full).split(path.sep).join('/'),
    size: data.length,
    sha1: crypto.createHash('sha1').update(data).digest('hex'),
  };
});

fs.mkdirSync(packDir, { recursive: true });
fs.writeFileSync(
  path.join(packDir, 'manifest.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2)
);
const count = (prefix) => files.filter((f) => f.path.startsWith(prefix)).length;
console.log(`modpack: ${count('mods/')} mods, ${count('resourcepacks/')} arquivos de resource pack, ${count('shaderpacks/')} de shaders, ${count('config/')} configs`);
