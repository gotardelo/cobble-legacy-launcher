# Cobble Legacy — Launcher (Fabric 1.21.1)

## ⬇️ Baixar

**[Baixar o instalador para Windows (Cobble-Legacy-Setup.exe)](https://github.com/gotardelo/cobble-legacy-launcher/releases/latest/download/Cobble-Legacy-Setup.exe)**

Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações → Executar assim mesmo**
(o instalador ainda não tem assinatura digital paga).

O launcher se atualiza sozinho: ao abrir, baixa a versão nova em segundo plano; os mods são
conferidos toda vez que o jogador clica em **Jogar** (ou no botão **Atualizar**, no topo).

## Para quem mantém o launcher

### Trocar mods, resource packs ou configs (o mais comum)
1. Coloque/tire os arquivos em `modpack/mods`, `modpack/resourcepacks`, `modpack/shaderpacks` ou `modpack/config`.
2. Dê dois cliques em **`Publicar modpack.bat`** (ou rode `npm run modpack:publish`).

Pronto: na próxima vez que cada jogador clicar em Jogar (ou em Atualizar), o jogo dele fica igual ao pack —
o que é novo é baixado, o que mudou é trocado e o que saiu é apagado. Mods que o próprio jogador colocou não são tocados.
Os arquivos ficam na Release `modpack` do GitHub (não no código).

- `modpack/defaults/options.txt`: configurações padrão do jogo, só para quem ainda não tem `options.txt`.
- Plugins do servidor não entram aqui: eles rodam só no servidor.

### Lançar uma versão nova do próprio launcher (código, visual)
1. Aumente `version` no `package.json` (ex.: 1.1.0 → 1.2.0).
2. `npm run dist`
3. `gh release create v1.2.0 dist/Cobble-Legacy-Setup.exe dist/Cobble-Legacy-Setup.exe.blockmap dist/latest.yml --latest`

Os launchers já instalados baixam sozinhos e mostram "Versão 1.2.0 pronta · Reiniciar".

---

Launcher desktop (Windows, macOS e Linux) feito com Electron. Ele:

- entra com **conta Microsoft** (conta original) ou **só com nick** (modo offline);
- baixa sozinho o **Java 21**, o **Minecraft 1.21.1** e o **Fabric Loader**;
- baixa os mods listados na configuração;
- pode entrar direto no servidor ao abrir o jogo.

Bibliotecas usadas como base:
- [minecraft-launcher-core](https://github.com/Pierce01/MinecraftLauncher-core): download e inicialização do jogo
- [msmc](https://github.com/Hanro50/MSMC): login Microsoft / Xbox

## Configurar o servidor

Edite o arquivo `launcher.config.json`:

```json
{
  "launcherName": "Cobble Legacy",
  "server": { "name": "Cobble Legacy", "address": "play.seuservidor.com", "port": 25565, "autoJoin": true },
  "minecraftVersion": "1.21.1",
  "fabricLoader": "latest",
  "gameFolder": ".cobble-legacy",
  "defaultRamMB": 4096,
  "mods": [
    { "file": "fabric-api.jar", "url": "https://cdn.modrinth.com/data/P7dR8mSH/versions/.../fabric-api-....jar" }
  ]
}
```

| Campo | O que faz |
|---|---|
| `server.address` / `port` | Endereço do servidor. Com `autoJoin: true`, o jogo já abre entrando nele. |
| `fabricLoader` | `"latest"` usa o loader estável mais recente. Também aceita uma versão fixa, como `"0.16.9"`. |
| `gameFolder` | Nome da pasta do jogo dentro de `%APPDATA%`. Fica separada do `.minecraft` normal. |
| `mods` | Mods baixados automaticamente para a pasta `mods/`. Use links diretos para o `.jar` (por exemplo, o botão de download do Modrinth). Mods que já existem na pasta não são baixados de novo. |

## Status do servidor

O launcher consulta o servidor a cada 30 segundos, do mesmo jeito que a lista de servidores do Minecraft. Ele mostra se o servidor está online ou offline, quantos jogadores estão dentro, o ping e a cabeça de quem está jogando. Não precisa configurar nada além de `server.address` e `server.port`.

## Mural de novidades

As novidades vêm de um arquivo JSON:

```json
{
  "news": [
    { "tag": "Evento", "date": "2026-12-20", "title": "Torneio de inauguração", "body": "Texto do aviso...", "url": "https://link-opcional" }
  ]
}
```

- **Etiquetas com cor própria:** `Novidade` (azul), `Evento` (laranja), `Dica` (verde) e `Manutenção` (vermelho).
- **Para atualizar sem gerar launcher novo:** hospede o arquivo num link público e coloque esse link em `newsUrl` no `launcher.config.json`. Um link "raw" do GitHub ou um Gist funciona. O launcher baixa a versão nova sempre que abre.
- **Sem `newsUrl`:** o launcher usa o `news.json` que vai junto com ele.

## Discord

- **Botão do Discord:** coloque o convite do servidor em `discord.inviteUrl`, por exemplo `"https://discord.gg/seuconvite"`.
- **Status "Jogando Cobble Legacy" no perfil:** precisa de um aplicativo no Discord.
  1. Entre em https://discord.com/developers/applications e clique em **New Application**. O nome que você der é o que aparece no perfil dos jogadores, então use "Cobble Legacy".
  2. Copie o **Application ID** e cole em `discord.clientId`.
  3. Em **Rich Presence → Art Assets**, envie a imagem do logo com o nome `logo`.

  O status mostra se o jogador está no launcher ou jogando, há quanto tempo, quantos jogadores estão online e um botão "Entrar no Discord". Só funciona com o Discord do PC aberto.

## Rodar e gerar o instalador

Requer o [Node.js](https://nodejs.org) LTS.

```bash
npm install
npm start        # abre o launcher para testar
npm run dist     # gera o instalador .exe em dist/
```

## Sobre "entrar com Mojang"

As contas Mojang foram desativadas: todas migraram para contas Microsoft em 2023, e o servidor de login da Mojang não aceita mais logins. Por isso, o launcher oferece duas opções:

1. **Microsoft**: para quem tem o Minecraft original (inclusive contas Mojang antigas que foram migradas).
2. **Só com nick (offline)**: o jogador só digita o nick. Só funciona se o servidor estiver com `online-mode=false` no `server.properties`. Nesse modo, ninguém tem a identidade verificada: qualquer pessoa pode entrar com o nick de outra. Use um plugin ou mod de autenticação (por exemplo, o [EasyAuth](https://modrinth.com/mod/easyauth) para Fabric), que pede `/register` e `/login` dentro do jogo.

## Onde ficam os arquivos

- Jogo, Java e mods: `%APPDATA%\.cobble-legacy\`
- Contas e configurações do launcher: `%APPDATA%\launcher-mine\`. O token da Microsoft é salvo criptografado com a proteção do sistema.
