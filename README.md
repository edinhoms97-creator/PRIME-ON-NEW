# PRIME ON 1.2.3

Player Xtream Codes para Android e Android TV, com a mesma interface disponível para teste no navegador. O aplicativo não fornece assinaturas, canais ou conteúdo de terceiros. Use uma conta e mídia autorizadas.

## Instalar e começar

1. **[Baixar PRIME ON 1.2.3 — APK release assinado (4,16 MB)](./downloads/PRIME-ON-1.2.3-release.apk?raw=true)**. Para Android 5.0 ou mais recente, com Android System WebView 76 ou superior. Alguns aparelhos antigos não oferecem essa atualização. Não é necessário extrair o APK.
2. **Pode atualizar diretamente as releases 1.1.2 a 1.2.2 deste repositório**, preservando a sessão e os dados locais. Se já instalou um APK de outra assinatura, leia a seção abaixo antes de continuar. A versão de teste `.debug` pode permanecer instalada.
3. Abra o APK no dispositivo ou use `adb install -r PRIME-ON-1.2.3-release.apk`. Confira a versão em **Informações do app** no Android. A tela de login foi preservada, inclusive o texto da versão anterior no rodapé.
4. Na tela **Xtream Codes**, informe o host ou a URL base do painel, usuário e senha nos campos separados. São aceitos porta, subpasta e o sufixo `player_api.php` ou `get.php`. Sem esquema, o app tenta HTTPS. Use o endereço final do servidor: a API não encaminha credenciais em redirecionamentos.
5. Sem uma conta, use **Entrar em modo demonstração**. O catálogo é local e a reprodução é simulada e identificada como **DEMO**. Para trocar de conta, abra **Perfil → Sair da conta**. À esquerda do login, abra **USUÁRIOS** e selecione um acesso para reconectar. Para apagar um acesso, escolha **Remover → Confirmar**.

### Assinatura

- A release 1.2.3 (código 16) usa `com.primeon.stream` e o mesmo certificado das releases 1.1.2 a 1.2.2. A instalação por cima do 1.0.0 original ou da versão 1.3.0 assinada com outra chave **não é compatível**. Desinstalar uma versão incompatível apaga seus dados locais, inclusive sessão, favoritos e histórico. Tenha os dados de acesso em mãos.
- SHA-256 do **arquivo**: `6fa7f78babc32140cd25e42f2b8185ff8c38a0d3405597564f018aad067ca10f`.
- Para conferir, execute `apksigner verify --verbose --print-certs PRIME-ON-1.2.3-release.apk`. A impressão digital SHA-256 do **certificado** da release é `e6c76d513fcb7ec12164422ca1f53b8f2c47beac739597ec31670cab82804f0e`. Não é o hash do arquivo. Atualizações dessa instalação devem manter a mesma chave de distribuição.
- Os testes usam `com.primeon.stream.debug`, outra instalação com dados próprios. O [workflow Android](.github/workflows/android.yml) valida a compilação da variante release **sem a chave privada** e publica apenas o artefato de teste `PRIME-ON-Android-debug`.

## O que mudou

A **1.2.3** ajusta apenas o carregamento das logos dos canais no APK, inclusive endereços HTTP e respostas de imagem com cabeçalhos genéricos.

### Compatibilidade e player da 1.2.2

A **1.2.2** amplia o mínimo para Android 5.0. O WebView precisa ser atualizado para a versão 76 ou superior; se não for possível, o aplicativo informa essa limitação na abertura. A reprodução e os codecs dependem do aparelho e do provedor. No Android 5, o decoder não oferece a opção de velocidade.

As barras de volume e brilho foram removidas do player. Use os controles do próprio aparelho para o volume. Um toque fora das opções alterna a visibilidade dos botões, sem pausar o vídeo. No controle, OK com os botões ocultos mostra os controles; escolha o botão de reprodução para pausar. **Voltar** fecha primeiro um menu aberto ou oculta os controles; com eles ocultos, outro Voltar sai da tela cheia. O botão Voltar na interface continua retornando diretamente.

### Navegação da 1.2.1

A **1.2.1** prioriza a navegação pelas pastas de canais, mantendo o visual e o player da 1.2.0. A lista aparece sem aguardar a programação; consultas para canais visíveis começam em segundo plano após a navegação se estabilizar. A fila é compartilhada entre telas, com até três resumos simultâneos, e descarta consultas pendentes de linhas que saíram de vista. Resumos recentes são reutilizados em memória e o cache persistente continua válido. Uma consulta já iniciada pode terminar, mas sua resposta não altera uma linha que saiu da tela. O canal em reprodução não é interrompido.

No controle remoto, → em Favoritos ou Watch List leva à grade, em vez da caixa de pesquisa; ← na primeira coluna retorna à pasta ativa. Isso também vale para as demais pastas de TV, filmes e séries. A velocidade efetiva depende da TV Box, da rede e do painel; os logos ainda dependem do carregamento de imagens. O guia completo do canal selecionado continua disponível sem esperar a fila de resumos.

### Player e abertura da 1.2.0

- **Abertura em TVs:** o Android decodifica o PNG local e o encaixa inteiro em uma camada nativa. Conta pelo menos 1,8 s a partir do primeiro desenho visível, enquanto o WebView prepara o login ou restaura a sessão. Há uma saída de segurança se a imagem ou o WebView falhar.
- **TV ao vivo:** o cabeçalho e o EPG em tela cheia acompanham o canal no ar. É possível rolar a programação, abrir os dados de uma atração e voltar à lista sem reiniciar o vídeo. Só confirmar outra opção ou usar as teclas de canal muda a sintonia.
- **Filmes e séries:** os controles centrais recuam e avançam 10 s e pausam ou retomam a reprodução. A barra permite buscar uma posição. O player mostra o título e, nas séries, temporada, número e nome do episódio. **Episódios** e **Próximo episódio** usam a ordem do catálogo, inclusive entre temporadas. A retomada é individual.
- **Opções da fonte:** a resolução vem do vídeo. Faixas de áudio alternativas, legendas e qualidades só são oferecidas quando disponíveis. Em séries, use **Configurações**. A velocidade vai de 0,5× a 2× em filmes e episódios.

### Comportamentos preservados

- **Descrição:** capa em quadro 2:3, miniaturas em 16:9 e espaço entre os dados, **Assistir**, **Watch List**, temporadas e episódios, mesmo em WebViews antigos. A imagem é encaixada inteira; se o endereço falhar, o app tenta outras artes do mesmo item.
- **Voltar:** nas abas Filmes e Séries, o app recupera a categoria, o filtro, as rolagens e o foco no título aberto, inclusive depois dos primeiros 60 itens. Se o título saiu da Watch List, o foco volta ao vizinho ou à pasta vazia.
- **Guia:** a programação segue o cursor, não a reprodução. Mudar de pasta ou percorrer a lista não interrompe o canal em exibição.
- **Hero:** só entram na rotação filmes com wallpaper horizontal carregado. Se nenhum candidato tiver imagem válida, a Home começa pelas seções, sem espaço vazio. Os títulos permanecem no catálogo.

Se a própria TV cortar as bordas da saída HDMI, escolha **Ajustar à tela** ou **Just Scan** no menu da TV. O APK requer um sistema compatível com Android; não é um aplicativo nativo para Tizen, webOS ou outros sistemas sem suporte a APK.

| Área | Implementação |
| --- | --- |
| Marca | A marca gráfica só aparece na abertura do app (arte local de 1280 × 720). Login, carregamento, cabeçalho e guia usam apenas texto. Ícones do Android, banner de TV e logos dos canais preservados. |
| Xtream | Autenticação e validade da conta em `player_api.php`; `get_live_categories`, `get_live_streams`, `get_short_epg`, `get_simple_data_table`, `get_vod_categories`, `get_vod_streams`, `get_vod_info`, `get_series_categories`, `get_series` e `get_series_info`. IDs separados por tipo; temporadas e episódios ordenados. |
| Entrada | Login fixo sob o teclado virtual, com **USUÁRIOS** à esquerda. A tela de carregamento acompanha a autenticação e a montagem da playlist até abrir o catálogo. Em caso de falha, o formulário volta com o motivo. |
| QR Code | À direita do login, o PNG local exibe **QR CODE · ACESSO RÁPIDO**. No celular com Android 7 ou superior, tocar no painel abre o endereço do código no app externo disponível, sem enviar os dados do formulário. No Android 5 ou 6, use a câmera de outro aparelho para escanear o QR: a abertura direta é bloqueada por segurança. Na TV, use a câmera do celular: o QR não recebe foco, não é um link e não reage ao controle ou ao mouse. |
| Home | O Hero verifica até 12 filmes de **Lançamentos** ou, se faltarem títulos, filmes recentes ou em alta. A arte da ficha prevalece sobre a da lista e as dimensões são conferidas antes da exibição. A rotação de 9 s só começa com dois ou mais fundos válidos. O destaque atual e os botões **Assistir** e **Mais informações** permanecem juntos até que a próxima imagem esteja pronta. Contas sem filmes mantêm o atalho de séries ou TV. |
| Seções | **Filmes em alta**, **Séries em alta** e **Canais** (histórico de TV), cada uma com sua própria lista em **Ver tudo** quando há itens. Continua valendo o progresso por filme ou episódio. |
| Cards | TV, filmes, séries, busca, listas, histórico e destaques usam proporção `187:218`, card completo incluindo a legenda. Imagens proporcionais e grade em lotes de 60. O guia da grade consulta os canais visíveis, no máximo três de cada vez. |
| Prévia de TV | A seleção de um canal abre a prévia com som, com a lista à esquerda, o vídeo à direita e a programação abaixo, sem botões. OK ou toque em outro canal sintoniza a prévia. OK ou toque no canal que já está no ar ou no vídeo abre a tela cheia. A transmissão permanece ao expandir e voltar. |
| Player | Montagem das rotas `/live/`, `/movie/` e `/series/` com segmentos codificados, ID do episódio e extensão do provedor. Somente os canais em tela cheia começam em **Preencher tela (sem corte)**. O sinal inteiro é ajustado à largura e à altura disponíveis: se as proporções forem diferentes, a imagem pode ficar mais larga ou alta. As faixas incorporadas pela própria emissora não são recortadas. Use **Proporção** ou `A` para voltar à **Proporção original**. A escolha vale durante a troca de canais e a ida e volta à prévia. A prévia sempre preserva a proporção. Filmes e episódios usam **Proporção original** por padrão; só o zoom opcional corta as bordas. Os ajustes 4:3 e 16:9 cabem dentro da tela. Para TV há uma tentativa alternativa entre HLS e MPEG-TS. |
| Erros | Prazo de 20 s para requisições de API, incluindo o corpo, e para início/retorno da reprodução. Há mensagens específicas para falhas de autenticação, HTTP, resposta vazia ou inválida, conexão, formato e decodificação. Erros não mostram a URL autenticada. |

### Cache e privacidade

- **Perfil → Atualizar playlist** faz uma sincronização sob demanda. O menu mostra a data e hora da última atualização. A primeira entrada autentica antes de usar dados salvos.
- O catálogo fica no IndexedDB, separado por servidor e usuário, com alternativa em `localStorage` quando o banco não está disponível. Uma sessão salva pode reabrir o último catálogo imediatamente. A atualização automática vence **72 h após a última carga**. Se o app estiver fechado, suspenso ou sem conexão, a verificação acontece ao abrir, voltar ao app ou recuperar a conexão. Fichas e episódios são buscados sob demanda e reutilizados por até 72 h.
- **Wallpapers:** apenas se faltar uma arte horizontal utilizável para o filme em destaque ou o painel demorar a responder, o app busca um fundo externo. Usa o ID IMDb informado pelo painel ou tenta obter esse ID pelo identificador numérico do filme no Wikidata, sem consulta à API do TMDb. Se necessário, pesquisa o título original, da ficha ou da lista sem etiquetas de lançamento, áudio ou qualidade no Cinemeta, conferindo o ano quando informado e descartando resultados ambíguos. A imagem de fundo é solicitada ao MetaHub pelo ID público. Esses serviços não recebem a URL do painel, a playlist, o usuário nem a senha. O cache de IDs considera a conta, o filme, o ano e os títulos normalizados, com validade de 30 min. A Home e a ficha reutilizam a última imagem validada em memória, sem misturar playlists. As fichas antigas são renovadas sob demanda para aproveitar os novos campos. A demonstração e os canais não fazem essa busca externa. A disponibilidade das imagens depende dos serviços e dos dados do filme, sem bloquear o player.
- **Programação (EPG):** a grade usa apenas o resumo. O guia e o player em tela cheia combinam o resumo e a tabela completa do painel, removem duplicatas e mostram a programação de até 72 h à frente. Aceita horários Unix, do painel e com fuso explícito, em formatos de resposta variados. Se necessário, amplia o resumo e consulta o `xmltv.php` do mesmo painel para canais com `epg_channel_id` ou `tvg_id`. O XML é lido em blocos, sob demanda, até 32 MiB por consulta. Quem atualizou da 1.1.2 pode usar **Perfil → Atualizar playlist** para receber os identificadores XMLTV sem esperar a atualização automática. Se faltarem dados, um aviso discreto acompanha os horários disponíveis. Os dados do guia são reutilizados por até 5 min para acompanhar as mudanças de programação.
- Falhas transitórias preservam os dados anteriores. Uma atualização parcial não apaga uma seção válida. **O cache é de dados, não de vídeo**: streams e imagens ainda não carregadas precisam de conexão. Uma conta expirada ou que receba negativa de autenticação deve entrar novamente.
- No APK, a sessão e a lista de usuários são registros distintos. No Android 6 ou superior usam AES-GCM e chave do Android Keystore. No Android 5 usam AES-CBC autenticado com HMAC-SHA256; chaves aleatórias são protegidas por RSA no Android Keystore. Nunca são gravados em texto puro. A lista inclui os logins bem-sucedidos e a sessão restaurada da 1.1.2, nunca a demonstração. No navegador, a sessão fica no `sessionStorage` da aba e a lista usa Web Crypto e IndexedDB, com chave não exportável. A senha e as URLs de reprodução não são usadas como dados do catálogo. **Sair da conta** remove a sessão e o cache da playlist, não o acesso salvo. Em aparelho compartilhado, remova o usuário também, pois qualquer pessoa com acesso ao app pode selecioná-lo. Favoritos, histórico e progresso permanecem separados por conta neste aparelho.
- Prefira **HTTPS**: o protocolo Xtream transmite credenciais na URL das requisições e dos streams. HTTP explícito é aceito para painéis legados, mas não cifra o tráfego. Não publique capturas de rede ou logs com esses endereços.

### Controles

| Ação | Teclado ou controle remoto |
| --- | --- |
| Navegar e selecionar | Setas e Enter/OK. `/` abre a pesquisa no catálogo. |
| Ficha da série | ↓ sai das ações e vai para a temporada ativa. ←/→ percorrem as temporadas, OK escolhe uma. ↓ entra nos episódios, ↑ no primeiro episódio retorna à temporada. |
| Guia de TV | Abra um canal ou use `I`/Info. Na lista, ↑/↓ percorrem canais sem sintonizar. Para trocar, use OK ou toque no canal desejado. |
| Pastas do guia | Na lista, ← ou ↑ no primeiro canal foca o seletor de pasta. Nele, ←/→ alternam pastas e ↓ ou OK volta à lista. No celular, toque na metade esquerda ou direita do seletor. |
| Programação | Na lista, → foca o vídeo e ↓ entra nos horários. `I`/Info também foca a programação. Percorra com ↑/↓ ou role por toque; ← retorna à lista. |
| Watch List e Favoritos | Toque e segure ou mantenha Enter/OK pressionado no card por 550 ms para adicionar ou remover filmes/séries da Watch List e canais dos Favoritos. O toque curto, `+` e Menu continuam disponíveis. |
| Reproduzir/pausar | Toque na área livre para mostrar ou ocultar os controles; isso não pausa. OK com controles ocultos os mostra e foca o botão de reprodução. Pressione OK no botão focado para pausar ou retomar. Espaço, `K` e as teclas de mídia continuam disponíveis como atalhos. |
| Filme ou episódio | Com o foco no vídeo ou na barra, ←/→ recuam ou avançam 10 s. ↓ a partir do vídeo acessa a barra e depois as opções. Em **Episódios**, ←/→ mudam de temporada, ↑/↓ percorrem os episódios e OK escolhe. |
| TV em tela cheia | ↓ ou `I`/Info entra na programação; ↑/↓ percorrem e OK abre os detalhes. ← retorna ao botão central. **EPG** oculta ou mostra o painel. CH+/CH− e PgUp/PgDn trocam o canal. **Lista de canais** retorna à prévia. |
| Outras opções | Setas, `Tab` ou Menu percorrem os controles. `A` alterna ajuste e preenchimento, `F` alterna tela cheia. Volume e brilho são ajustados fora do player, nos controles do aparelho. |
| Fechar | Esc ou Voltar fecha primeiro o menu de opções, depois oculta os controles visíveis. Com os controles ocultos, outro Voltar retorna à prévia de TV ou fecha o filme/episódio. Outro Voltar ou toque no texto PRIME ON fecha a prévia. O app libera a mídia na troca, ao fechar e ao sair do Android. |

## Desenvolvimento

### Interface web

Com Node.js 22 e npm, na raiz do repositório:

```sh
npm ci
npm run dev
```

O servidor escuta na porta 4173 (ou `PORT`). Abra `/` para entrar ou `/?demo=1` para demonstração sem sessão prévia. `npm run build` gera `build/assets/www/` com JavaScript empacotado, estilos, imagens, fontes, HLS.js e mpegts.js locais, sem depender de CDN.

A web usa `fetch` direto e depende do CORS do provedor, das regras de conteúdo misto e dos codecs do navegador. Uma página HTTPS normalmente não pode consultar um painel HTTP. **Não há proxy público**. No APK, a interface vem de uma origem virtual local; o `AppClient` intercepta a rota interna da API e consulta `player_api.php` ou `xmltv.php` fora da thread da interface. A rota separada de wallpapers só aceita a busca de filmes no Cinemeta e a correspondência de IDs no Wikidata por HTTPS. O vídeo usa `MediaPlayer` e `TextureView` nativos, sem depender de CORS. Codecs, formatos e suporte a busca também dependem do aparelho e do servidor.

Para trocar de faixa, o Android usa as trilhas expostas pelo `MediaPlayer`, incluindo texto temporizado e formatos de legenda de texto compatíveis. Em filmes e episódios HLS, a seleção manual requer pelo menos duas variantes reproduzíveis do manifesto. O APK mantém o modo adaptativo se abrir uma variante separada faria perder áudio ou legendas externas. No navegador a versão completa do HLS.js permite selecionar variantes, áudio alternativo e legendas WebVTT. Fontes sem essas opções não recebem faixas ou qualidades simuladas.

### Montar o APK localmente

Pré-requisitos: JDK 17, Android SDK com `ANDROID_HOME` definido, `sdkmanager` no PATH e Node.js 22. O projeto inclui Gradle Wrapper 8.14.3, Android Gradle Plugin 8.10.1 e usa `compileSdk`/`targetSdk` 35, `minSdk` 21.

```sh
sdkmanager "platforms;android-35" "build-tools;35.0.0" "platform-tools"
npm ci
```

Para gerar uma **release assinada**, defina `PRIME_ON_KEYSTORE` com o caminho absoluto do keystore de distribuição e `PRIME_ON_KEY_ALIAS` com o alias. A senha é solicitada no terminal pelo `apksigner`, fora do comando:

```sh
./scripts/apk.sh release
```

O script executa `:app:assembleRelease`, alinha e assina o pacote, verifica a assinatura e grava o APK e o SHA-256 em `build/download/`. Preserve uma cópia segura da chave e guarde a senha separadamente. Nunca envie keystores, senhas, playlists ou URLs autenticadas ao Git.

Para testes, `./scripts/apk.sh` ou `./scripts/apk.sh debug` usa `:app:assembleDebug`, sem a chave de distribuição. A tarefa `buildWeb` roda antes do build Android. No Windows, depois de `npm ci`, use `gradlew.bat :app:assembleDebug` para teste ou **Generate Signed Bundle / APK** no Android Studio para a release.

### Testes

```sh
npm test
npx playwright install --with-deps chromium
npm run test:ui
./scripts/test-android.sh
./scripts/test-device.sh
```

- `npm run test:ui -- --grep "Encaixe HDMI"` seleciona só os três cenários de layout: TV Box HD, Stick Full HD e TV 4K. Os perfis simulados verificam o login, a matriz do QR nos 90% centrais, as medidas do cabeçalho, cards, espaçamentos e logos em relação ao celular, além de setas, Enter e Voltar. Não são testes em aparelhos físicos.
- Os testes Node usam respostas sintéticas e IndexedDB em memória. Cobrem API, dados inconsistentes, URLs, expiração, cache, sincronização, falhas e isolamento entre contas.
- A suíte Playwright usa FFmpeg no PATH, um painel simulado e arquivos de mídia gerados durante o teste. Verifica abertura, marca tipográfica, login fixo, QR Code no celular e na TV, usuários, carregamento, navegação, mesma imagem entre Hero e detalhes com painéis e catálogo externo simulados, filtro de imagens inválidas e respostas atrasadas, proporções da ficha, navegação por temporadas e episódios, retorno à posição na grade, toque longo, Enter, atualização após três dias, consulta ao guia sem troca do sinal, marcas nos quatro cantos em sinais 4:3 e 16:9, tela 20:9 e posição dos controles, busca temporal, áudio, pausa, troca de canais, EPG, retomada por episódio e limpeza. Também verifica o splash de TV com decodificação atrasada, a ausência dos controles de volume e brilho e um HLS com duas variantes, áudio alternativo e WebVTT. Os casos HLS e TS exigem suporte H.264/AAC no navegador.
- `test-android.sh` compila as classes principais e verifica o enquadramento, as variantes HLS, os tipos de aparelho e os destinos HTTP na JVM. `test-device.sh` requer um **emulador de teste limpo**, ADB e FFmpeg com `libx264`. Gera um MP4 4:3 com dois áudios e legenda, variantes HLS e um sinal de TV com marcas nos quatro cantos e instala os APKs de teste para exercitar WebView, toque no QR com a abertura externa interceptada, conexão ao painel local sem CORS, OK longo do controle, desenho do splash de TV, reprodução nativa, velocidade, faixas, próximo episódio, troca de resolução e captura dos quatro cantos na prévia e no canal expandido, aspecto original manual, retorno à prévia, sessão, cache, logout e reentrada por Usuários. O painel e o vídeo sintéticos não fazem parte do APK de uso.
- O [workflow](.github/workflows/android.yml) separa montagem do APK, testes de interface e instrumentação em emuladores Android 5 e Android 15. O Android 5 testa instalação, abertura e Keystore; a reprodução completa é testada no Android 15 e requer WebView atualizado nos aparelhos antigos. É acionado por push com alteração não limitada a Markdown, ou manualmente quando o workflow estiver na branch padrão. Para homologação, teste também com seu painel autorizado e o controle e codecs do aparelho de destino.

### Organização

- `web/js/api/`: cliente Xtream, provedor, normalização e catálogo de demonstração.
- `web/js/core/`: armazenamento, cache, rotas, DOM e navegação por foco.
- `web/js/screens/` e `web/js/ui/`: telas, cards, grades, busca, integração de reprodução e controles.
- `web/css/` e `web/assets/`: estilos e recursos visuais da interface. Licenças de fontes em `web/assets/fonts/`; licença do saxes em `web/assets/licenses/`; licenças de xmlchars e das bibliotecas de mídia copiadas pelo build para `vendor/`.
- `app/src/main/`: manifesto, recursos Android, Activity, WebView local, sessão e reprodução nativa.
- `tests/`, `app/src/androidTest/`, `scripts/` e `.github/workflows/`: verificações e automação. Somente APKs assinados de distribuição ficam em `downloads/`. Os demais binários, o APK de origem e as chaves ficam fora do Git.
