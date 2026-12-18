// Mural de novidades: lê um JSON online (newsUrl) para você atualizar sem gerar launcher novo.
// Se estiver sem internet, mostra a última versão baixada; se nunca baixou, usa o news.json embutido.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const cacheFile = () => path.join(app.getPath('userData'), 'news-cache.json');
const bundledFile = path.join(__dirname, '..', 'news.json');

function sanitize(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.news) ? data.news : [];
  return list
    .filter((n) => n && n.title)
    .slice(0, 30)
    .map((n) => ({
      title: String(n.title),
      body: n.body ? String(n.body) : '',
      date: n.date ? String(n.date) : '',
      tag: n.tag ? String(n.tag) : '',
      // só links http(s) podem ser abertos
      url: typeof n.url === 'string' && /^https?:\/\//i.test(n.url) ? n.url : '',
    }));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

async function getNews(newsUrl) {
  if (newsUrl) {
    try {
      const res = await fetch(newsUrl, { headers: { 'Cache-Control': 'no-cache' } });
      if (res.ok) {
        const items = sanitize(await res.json());
        fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
        fs.writeFileSync(cacheFile(), JSON.stringify(items));
        return { items, source: 'online' };
      }
    } catch {
      // cai para o cache abaixo
    }
    const cached = readJson(cacheFile());
    if (cached) return { items: sanitize(cached), source: 'cache' };
  }
  return { items: sanitize(readJson(bundledFile)), source: 'local' };
}

module.exports = { getNews };
