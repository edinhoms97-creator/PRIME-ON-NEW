# PRIME ON 1.1.1

Player Xtream Codes para Android e Android TV, com a mesma interface disponível para teste no navegador. A versão de teste pode ser instalada **sem remover o PRIME ON 1.0.0**. O aplicativo não fornece assinaturas, canais ou conteúdo de terceiros. Use uma conta e mídia autorizadas.

## Instalar e começar

1. Em [GitHub Actions — PRIME ON - APK Android](https://github.com/edinhoms97-creator/PRIME-ON-NEW/actions/workflows/android.yml), abra a execução da revisão desejada. Em **Artifacts**, baixe `PRIME-ON-Android-debug` e extraia o ZIP. O GitHub pode exigir login. A retenção configurada é de 30 dias.
2. Confira o arquivo `.sha256` que acompanha o APK. Em Linux, no diretório extraído, execute `sha256sum -c PRIME-ON-1.1.1-debug.apk.sha256`.
3. Instale `PRIME-ON-1.1.1-debug.apk` em um dispositivo com Android 7.0 ou mais recente e Android System WebView atualizado. Com ADB: `adb install PRIME-ON-1.1.1-debug.apk`.
4. Na tela **Xtream Codes**, informe o host ou a URL base do painel, usuário e senha nos campos separados. São aceitos porta, subpasta e o sufixo `player_api.php` ou `get.php`. Sem esquema, o app tenta HTTPS. Use o endereço final do servidor: a API não encaminha credenciais em redirecionamentos.
5. Sem uma conta, use **Entrar em modo demonstração**. O catálogo é local e a reprodução é simulada e identificada como **DEMO**. Para trocar de conta, abra **Perfil → Sair da conta**.

### Assinatura

- O material de partida era o **APK 1.0.0**, sem projeto Gradle nem chave privada. A interface, fontes, imagens e ícones foram recuperados dos recursos do APK. A camada Android, os módulos editáveis e o processo de build foram reconstruídos. Não é possível assinar uma atualização da instalação original apenas com o certificado público contido no APK.
- O teste usa `com.primeon.stream.debug` (código 3), separado de `com.primeon.stream`. É uma compilação de depuração, não de distribuição. Não compartilha dados com o app 1.0.0. Builds em máquinas ou execuções diferentes podem ter assinaturas e hashes diferentes. Nesse caso, para trocar de versão de teste pode ser necessário desinstalar **somente a variante `.debug`**, perdendo os dados locais dessa variante.
- Para uma atualização de produção, use a identidade `com.primeon.stream` e a chave de assinatura compatível com a instalação original. `./gradlew :app:assembleRelease` prepara o APK sem assinatura. Assine em ambiente seguro, por exemplo com **Generate Signed Bundle / APK** no Android Studio, e verifique com `apksigner verify --verbose`. Não envie keystores, senhas, playlists ou URLs autenticadas ao repositório. O workflow não utiliza segredos de produção.

## O que mudou

A versão de partida trazia a interface em um pacote web compilado. Havia inconsistências entre os identificadores do destaque e da ficha, proporções diferentes nas grades e controles do player que não correspondiam aos elementos desenhados. A estrutura de navegação, o tema monocromático, os gradientes, as fontes e a forma dos cards de TV foram mantidos.

| Área | Implementação |
| --- | --- |
| Xtream | Autenticação e validade da conta em `player_api.php`; `get_live_categories`, `get_live_streams`, `get_short_epg`, `get_simple_data_table`, `get_vod_categories`, `get_vod_streams`, `get_vod_info`, `get_series_categories`, `get_series` e `get_series_info`. IDs separados por tipo; temporadas e episódios ordenados. |
| Entrada | Uma tela de carregamento acompanha a autenticação e a montagem da playlist até abrir o catálogo. Em caso de falha, o formulário volta com o motivo. |
| Home | Até 12 filmes de **Lançamentos**. A arte de fundo vem da ficha ou listagem do próprio painel (backdrop/fanart), com pôster e imagem local como alternativas. Não há consulta direta à API do TMDb. Se a pasta não trouxer títulos, são usados filmes recentes ou em alta; os destaques de séries/TV só aparecem em contas sem filmes. A rotação de 9 s e os botões **Assistir** e **Mais informações** continuam vinculados ao item exibido. |
| Seções | **Filmes em alta**, **Séries em alta** e **Canais** (histórico de TV), cada uma com sua própria lista em **Ver tudo** quando há itens. Continua valendo o progresso por filme ou episódio. |
| Cards | TV, filmes, séries, busca, listas, histórico e destaques usam proporção `187:218`, card completo incluindo a legenda. Imagens proporcionais e grade em lotes de 60. O guia da grade consulta os canais visíveis, no máximo três de cada vez. |
| Player | Montagem das rotas `/live/`, `/movie/` e `/series/` com segmentos codificados, ID do episódio e extensão do provedor. Os canais começam em **Preencher**, com escala proporcional e corte central apenas quando o formato difere da tela. Filmes e episódios começam em **Ajustar**, sem corte. O botão de aspecto continua disponível nos dois modos. Para TV há uma tentativa alternativa entre HLS e MPEG-TS. |
| Erros | Prazo de 20 s para requisições de API, incluindo o corpo, e para início/retorno da reprodução. Há mensagens específicas para falhas de autenticação, HTTP, resposta vazia ou inválida, conexão, formato e decodificação. Erros não mostram a URL autenticada. |

### Cache e privacidade

- **Perfil → Atualizar playlist** faz uma sincronização sob demanda. O menu mostra a data e hora da última atualização. A primeira entrada autentica antes de usar dados salvos.
- O catálogo fica no IndexedDB, separado por servidor e usuário, com alternativa em `localStorage` quando o banco não está disponível. Uma sessão salva pode reabrir o último catálogo imediatamente. A atualização automática vence **72 h após a última carga**. Se o app estiver fechado, suspenso ou sem conexão, a verificação acontece ao abrir, voltar ao app ou recuperar a conexão. Fichas e episódios são buscados sob demanda e reutilizados por até 72 h.
- **Programação (EPG):** a grade usa apenas o resumo. O detalhe do canal consulta também a tabela completa, combina os horários, remove duplicatas e mostra o programa atual e os próximos, agrupados por dia, até 72 h à frente. Se faltarem dados, um aviso discreto acompanha os horários disponíveis. Os dados do guia são reutilizados por até 5 min para acompanhar as mudanças de programação.
- Falhas transitórias preservam os dados anteriores. Uma atualização parcial não apaga uma seção válida. **O cache é de dados, não de vídeo**: streams e imagens ainda não carregadas precisam de conexão. Uma conta expirada ou que receba negativa de autenticação deve entrar novamente.
- No APK, a sessão é cifrada com AES-GCM e chave do Android Keystore. No navegador ela fica no `sessionStorage` da aba. A senha e as URLs de reprodução não são usadas como dados do catálogo. Sair remove a sessão e o cache da playlist. Favoritos, histórico e progresso permanecem separados por conta neste aparelho.
- Prefira **HTTPS**: o protocolo Xtream transmite credenciais na URL das requisições e dos streams. HTTP explícito é aceito para painéis legados, mas não cifra o tráfego. Não publique capturas de rede ou logs com esses endereços.

### Controles

| Ação | Teclado ou controle remoto |
| --- | --- |
| Navegar e selecionar | Setas e Enter/OK. `/` abre a pesquisa no catálogo. |
| Programação | Toque na linha de programação ou use `I`/Info sobre o canal. Percorra os horários com ↑ e ↓. |
| Watch List e Favoritos | Toque e segure ou mantenha Enter/OK pressionado no card por 550 ms para adicionar ou remover filmes/séries da Watch List e canais dos Favoritos. O toque curto, `+` e Menu continuam disponíveis. |
| Reproduzir/pausar | Espaço, `K`, controle de mídia ou OK no vídeo. |
| Filme ou episódio | ← e → recuam ou avançam 10 s; a barra permite escolher a posição. O progresso é salvo por filme ou episódio. |
| TV ao vivo | Setas, canal anterior/próximo ou CH+/CH− percorrem os canais da lista ativa. |
| Volume, aspecto e tela cheia | Controle de volume, `M` para mudo, `A` para alternar ajuste/preenchimento, `F` para tela cheia. `Tab` ou Menu percorre os controles do player. |
| Fechar | Botão ×, Esc ou Voltar. A fonte é liberada na troca, ao fechar e na saída do app Android, sem deixar o áudio tocando. |

## Desenvolvimento

### Interface web

Com Node.js 22 e npm, na raiz do repositório:

```sh
npm ci
npm run dev
```

O servidor escuta na porta 4173 (ou `PORT`). Abra `/` para entrar ou `/?demo=1` para demonstração sem sessão prévia. `npm run build` gera `build/assets/www/` com JavaScript empacotado, estilos, imagens, fontes, HLS.js e mpegts.js locais, sem depender de CDN.

A web usa `fetch` direto e depende do CORS do provedor, das regras de conteúdo misto e dos codecs do navegador. Uma página HTTPS normalmente não pode consultar um painel HTTP. **Não há proxy público**. No APK, a interface vem de uma origem virtual local; o `AppClient` intercepta a rota interna da API e consulta `player_api.php` fora da thread da interface. O vídeo usa `MediaPlayer` e `TextureView` nativos, sem depender de CORS. Codecs, formatos e suporte a busca também dependem do aparelho e do servidor.

### Montar o APK localmente

Pré-requisitos: JDK 17, Android SDK com `ANDROID_HOME` definido, `sdkmanager` no PATH e Node.js 22. O projeto inclui Gradle Wrapper 8.14.3, Android Gradle Plugin 8.10.1 e usa `compileSdk`/`targetSdk` 35, `minSdk` 24.

```sh
sdkmanager "platforms;android-35" "build-tools;35.0.0" "platform-tools"
npm ci
./scripts/apk.sh
```

O script chama `./gradlew --no-daemon :app:assembleDebug`, verifica o alinhamento e a assinatura e grava APK e SHA-256 em `build/download/`. A tarefa `buildWeb` roda antes do build Android. No Windows, depois de `npm ci`, use `gradlew.bat :app:assembleDebug`; o APK fica em `app/build/outputs/apk/debug/app-debug.apk`.

### Testes

```sh
npm test
npx playwright install --with-deps chromium
npm run test:ui
./scripts/test-android.sh
./scripts/test-device.sh
```

- Os testes Node usam respostas sintéticas e IndexedDB em memória. Cobrem API, dados inconsistentes, URLs, expiração, cache, sincronização, falhas e isolamento entre contas.
- A suíte Playwright usa FFmpeg no PATH, um painel simulado e arquivos de mídia gerados durante o teste. Verifica carregamento, navegação, Hero, proporções em quatro telas, toque longo, Enter, atualização após três dias, guia, busca temporal, áudio, pausa, troca de canais e limpeza. Os casos HLS e TS exigem suporte H.264/AAC no navegador.
- `test-android.sh` compila as classes principais e verifica o enquadramento e os destinos HTTP na JVM. `test-device.sh` requer um **emulador de teste limpo**, ADB e FFmpeg com `libx264`. Gera um MP4 4:3 e instala os APKs de teste para exercitar WebView, conexão ao painel local sem CORS, OK longo do controle, reprodução nativa, retorno, sessão, cache e logout. O painel e o vídeo sintéticos não fazem parte do APK de uso.
- O [workflow](.github/workflows/android.yml) separa montagem do APK, testes de interface e instrumentação em emulador Android 15. É acionado por push com alteração não limitada a Markdown, ou manualmente quando o workflow estiver na branch padrão. Para homologação, teste também com seu painel autorizado e o controle e codecs do aparelho de destino.

### Organização

- `web/js/api/`: cliente Xtream, provedor, normalização e catálogo de demonstração.
- `web/js/core/`: armazenamento, cache, rotas, DOM e navegação por foco.
- `web/js/screens/` e `web/js/ui/`: telas, cards, grades, busca, integração de reprodução e controles.
- `web/css/` e `web/assets/`: estilos e recursos visuais da interface. Licenças de fontes em `web/assets/fonts/`; licenças das bibliotecas de mídia são copiadas pelo build para `vendor/`.
- `app/src/main/`: manifesto, recursos Android, Activity, WebView local, sessão e reprodução nativa.
- `tests/`, `app/src/androidTest/`, `scripts/` e `.github/workflows/`: verificações e automação. Binários gerados, APK de origem e chaves ficam fora do Git.
