# PRIME ON 1.1.8

Player Xtream Codes para Android e Android TV, com a mesma interface disponível para teste no navegador. O aplicativo não fornece assinaturas, canais ou conteúdo de terceiros. Use uma conta e mídia autorizadas.

## Instalar e começar

1. **[Baixar PRIME ON 1.1.8 — APK release assinado (4,06 MB)](./downloads/PRIME-ON-1.1.8-release.apk?raw=true)**. Para Android 7.0 ou mais recente com Android System WebView atualizado. Não é necessário extrair o APK.
2. **Pode atualizar diretamente as releases 1.1.2, 1.1.3, 1.1.4, 1.1.5, 1.1.6 e 1.1.7 deste repositório**, preservando a sessão e os dados locais. Se já instalou um APK de outra assinatura, leia a seção abaixo antes de continuar. A versão de teste `.debug` pode permanecer instalada.
3. Abra o APK no dispositivo ou use `adb install -r PRIME-ON-1.1.8-release.apk`.
4. Na tela **Xtream Codes**, informe o host ou a URL base do painel, usuário e senha nos campos separados. São aceitos porta, subpasta e o sufixo `player_api.php` ou `get.php`. Sem esquema, o app tenta HTTPS. Use o endereço final do servidor: a API não encaminha credenciais em redirecionamentos.
5. Sem uma conta, use **Entrar em modo demonstração**. O catálogo é local e a reprodução é simulada e identificada como **DEMO**. Para trocar de conta, abra **Perfil → Sair da conta**. À esquerda do login, abra **USUÁRIOS** e selecione um acesso para reconectar. Para apagar um acesso, escolha **Remover → Confirmar**.

### Assinatura

- A release 1.1.8 (código 11) usa `com.primeon.stream` e o mesmo certificado das releases 1.1.2, 1.1.3, 1.1.4, 1.1.5, 1.1.6 e 1.1.7. A instalação por cima do 1.0.0 original ou da versão 1.3.0 assinada com outra chave **não é compatível**. Desinstalar uma versão incompatível apaga seus dados locais, inclusive sessão, favoritos e histórico. Tenha os dados de acesso em mãos.
- SHA-256 do **arquivo**: `c7fc11e92bbd92a00a402c9bc3f79b3f1793413aedbfd8c033b51f806f02d88a`.
- Para conferir, execute `apksigner verify --verbose --print-certs PRIME-ON-1.1.8-release.apk`. A impressão digital SHA-256 do **certificado** da release é `e6c76d513fcb7ec12164422ca1f53b8f2c47beac739597ec31670cab82804f0e`. Não é o hash do arquivo. Atualizações dessa instalação devem manter a mesma chave de distribuição.
- Os testes usam `com.primeon.stream.debug`, outra instalação com dados próprios. O [workflow Android](.github/workflows/android.yml) valida a compilação da variante release **sem a chave privada** e publica apenas o artefato de teste `PRIME-ON-Android-debug`.

## O que mudou

A 1.1.8 usa **a mesma interface no celular, TV Box, Stick, TV e projetor Android**. A largura disponível determina quantas colunas cabem na tela. O cabeçalho, as grades, os cards de canais e as logos seguem as medidas do celular na 1.1.6. A navegação por setas destaca o card com uma borda branca, sem deslocá-lo. As setas percorrem as linhas sem saltar para o menu ou para o botão de favorito. Ao mudar de linha, a rolagem acompanha o card selecionado.

Em WebViews antigos, as imagens dos cards podiam ter largura zero mesmo depois de carregadas. Os cards agora reservam essa área explicitamente. Se a imagem não abrir, o app tenta as alternativas do mesmo item fornecidas pelo painel. Inter e Playfair Display usam arquivos locais de peso fixo para preservar o espaçamento das letras nesses WebViews.

Se a própria TV cortar as bordas da saída HDMI, escolha **Ajustar à tela** ou **Just Scan** no menu da TV. O APK requer um sistema compatível com Android; não é um aplicativo nativo para Tizen, webOS ou outros sistemas sem suporte a APK.

| Área | Implementação |
| --- | --- |
| Marca | A marca gráfica só aparece na abertura do app (arte local de 1280 × 720). Login, carregamento, cabeçalho e guia usam apenas texto. Ícones do Android, banner de TV e logos dos canais preservados. |
| Xtream | Autenticação e validade da conta em `player_api.php`; `get_live_categories`, `get_live_streams`, `get_short_epg`, `get_simple_data_table`, `get_vod_categories`, `get_vod_streams`, `get_vod_info`, `get_series_categories`, `get_series` e `get_series_info`. IDs separados por tipo; temporadas e episódios ordenados. |
| Entrada | Login fixo sob o teclado virtual, com **USUÁRIOS** à esquerda. A tela de carregamento acompanha a autenticação e a montagem da playlist até abrir o catálogo. Em caso de falha, o formulário volta com o motivo. |
| QR Code | À direita do login, o PNG local exibe **QR CODE · ACESSO RÁPIDO**. No celular, tocar no painel abre o endereço do código no app externo disponível, sem enviar os dados do formulário. Na TV, use a câmera do celular: o QR não recebe foco, não é um link e não reage ao controle ou ao mouse. |
| Home | Até 12 filmes de **Lançamentos**. O Hero exibe o wallpaper horizontal inteiro, sem esticar ou recortar a cena. A arte da ficha prevalece sobre a da lista mesmo quando chega depois. O app confere as dimensões reais antes de exibir o fundo, inclusive quando o mesmo endereço consta em mais de um campo. A capa continua nos cards e na ficha, nunca como substituta do wallpaper. Sem imagem correspondente, o fundo permanece neutro. Se a pasta não trouxer títulos, são usados filmes recentes ou em alta; séries/TV só aparecem em contas sem filmes. A rotação de 9 s e os botões **Assistir** e **Mais informações** continuam vinculados ao item exibido. |
| Seções | **Filmes em alta**, **Séries em alta** e **Canais** (histórico de TV), cada uma com sua própria lista em **Ver tudo** quando há itens. Continua valendo o progresso por filme ou episódio. |
| Cards | TV, filmes, séries, busca, listas, histórico e destaques usam proporção `187:218`, card completo incluindo a legenda. Imagens proporcionais e grade em lotes de 60. O guia da grade consulta os canais visíveis, no máximo três de cada vez. |
| Prévia de TV | A seleção de um canal abre a prévia com som, com a lista à esquerda, o vídeo à direita e a programação abaixo, sem botões. Toque no vídeo ou no canal selecionado, ou pressione OK, para expandir. A transmissão, o volume e o mudo escolhido pelo usuário são mantidos ao expandir e voltar. |
| Player | Montagem das rotas `/live/`, `/movie/` e `/series/` com segmentos codificados, ID do episódio e extensão do provedor. Somente os canais em tela cheia começam em **Preencher tela (sem corte)**. O sinal inteiro é ajustado à largura e à altura disponíveis: se as proporções forem diferentes, a imagem pode ficar mais larga ou alta. As faixas incorporadas pela própria emissora não são recortadas. Use o botão de aspecto ou `A` para voltar à **Proporção original**. A escolha vale durante a troca de canais e a ida e volta à prévia. A prévia sempre preserva a proporção. Filmes e episódios continuam em **Ajustar** por padrão, com preenchimento por corte opcional. Para TV há uma tentativa alternativa entre HLS e MPEG-TS. |
| Erros | Prazo de 20 s para requisições de API, incluindo o corpo, e para início/retorno da reprodução. Há mensagens específicas para falhas de autenticação, HTTP, resposta vazia ou inválida, conexão, formato e decodificação. Erros não mostram a URL autenticada. |

### Cache e privacidade

- **Perfil → Atualizar playlist** faz uma sincronização sob demanda. O menu mostra a data e hora da última atualização. A primeira entrada autentica antes de usar dados salvos.
- O catálogo fica no IndexedDB, separado por servidor e usuário, com alternativa em `localStorage` quando o banco não está disponível. Uma sessão salva pode reabrir o último catálogo imediatamente. A atualização automática vence **72 h após a última carga**. Se o app estiver fechado, suspenso ou sem conexão, a verificação acontece ao abrir, voltar ao app ou recuperar a conexão. Fichas e episódios são buscados sob demanda e reutilizados por até 72 h.
- **Wallpapers:** apenas se faltar uma arte horizontal utilizável para o filme em destaque ou o painel demorar a responder, o app busca um fundo externo. Usa o ID IMDb informado pelo painel ou tenta obter esse ID pelo identificador numérico do filme no Wikidata, sem consulta à API do TMDb. Se necessário, pesquisa o título original, da ficha ou da lista sem etiquetas de lançamento, áudio ou qualidade no Cinemeta, conferindo o ano quando informado e descartando resultados ambíguos. A imagem de fundo é solicitada ao MetaHub pelo ID público. Esses serviços não recebem a URL do painel, a playlist, o usuário nem a senha. O cache de IDs considera a conta, o filme, o ano e os títulos normalizados, com validade de 30 min. A Home e a ficha reutilizam a última imagem validada em memória, sem misturar playlists. As fichas antigas são renovadas sob demanda para aproveitar os novos campos. A demonstração e os canais não fazem essa busca externa. A disponibilidade das imagens depende dos serviços e dos dados do filme, sem bloquear o player.
- **Programação (EPG):** a grade usa apenas o resumo. A prévia combina o resumo e a tabela completa do painel, remove duplicatas e mostra o programa atual e os próximos, agrupados por dia, até 72 h à frente. Aceita horários Unix, do painel e com fuso explícito, em formatos de resposta variados. Se necessário, amplia o resumo e consulta o `xmltv.php` do mesmo painel para canais com `epg_channel_id` ou `tvg_id`. O XML é lido em blocos, sob demanda, até 32 MiB por consulta. Quem atualizou da 1.1.2 pode usar **Perfil → Atualizar playlist** para receber os identificadores XMLTV sem esperar a atualização automática. Se faltarem dados, um aviso discreto acompanha os horários disponíveis. Os dados do guia são reutilizados por até 5 min para acompanhar as mudanças de programação.
- Falhas transitórias preservam os dados anteriores. Uma atualização parcial não apaga uma seção válida. **O cache é de dados, não de vídeo**: streams e imagens ainda não carregadas precisam de conexão. Uma conta expirada ou que receba negativa de autenticação deve entrar novamente.
- No APK, a sessão e a lista de usuários são registros distintos, cifrados com AES-GCM e chave do Android Keystore. A lista inclui os logins bem-sucedidos e a sessão restaurada da 1.1.2, nunca a demonstração. No navegador, a sessão fica no `sessionStorage` da aba e a lista usa Web Crypto e IndexedDB, com chave não exportável. A senha e as URLs de reprodução não são usadas como dados do catálogo. **Sair da conta** remove a sessão e o cache da playlist, não o acesso salvo. Em aparelho compartilhado, remova o usuário também, pois qualquer pessoa com acesso ao app pode selecioná-lo. Favoritos, histórico e progresso permanecem separados por conta neste aparelho.
- Prefira **HTTPS**: o protocolo Xtream transmite credenciais na URL das requisições e dos streams. HTTP explícito é aceito para painéis legados, mas não cifra o tráfego. Não publique capturas de rede ou logs com esses endereços.

### Controles

| Ação | Teclado ou controle remoto |
| --- | --- |
| Navegar e selecionar | Setas e Enter/OK. `/` abre a pesquisa no catálogo. |
| Guia de TV | Selecione o canal ou use `I`/Info. Na lista, ↑/↓ trocam o canal; ← foca a categoria, onde ←/→ alternam categorias e ↓ volta à lista. No toque, use as metades esquerda/direita do nome da categoria. |
| Programação | Na lista, → foca o vídeo e ↓ entra nos horários. `I`/Info também foca a programação. Percorra com ↑/↓ ou role por toque; ← retorna à lista. OK no canal ou na prévia abre o player normal. |
| Watch List e Favoritos | Toque e segure ou mantenha Enter/OK pressionado no card por 550 ms para adicionar ou remover filmes/séries da Watch List e canais dos Favoritos. O toque curto, `+` e Menu continuam disponíveis. |
| Reproduzir/pausar | Na tela cheia, toque no vídeo para ver os controles. Apenas o botão de pausa/reprodução muda o estado por toque. Pelo teclado ou controle: Espaço, `K`, tecla de mídia ou OK no vídeo. |
| Filme ou episódio | ← e → recuam ou avançam 10 s; a barra permite escolher a posição. O progresso é salvo por filme ou episódio. |
| TV ao vivo | Setas, canal anterior/próximo ou CH+/CH− percorrem os canais da lista ativa. |
| Volume, aspecto e tela cheia | Controle de volume, `M` para mudo, `A` para alternar ajuste/preenchimento, `F` para tela cheia. `Tab` ou Menu percorre os controles do player. |
| Fechar | Botão ×, Esc ou Voltar. Na TV, o primeiro Voltar retorna ao guia. Outro Voltar ou toque no texto PRIME ON fecha a prévia. A fonte é liberada na troca, ao fechar e na saída do app Android, sem deixar o áudio tocando. |

## Desenvolvimento

### Interface web

Com Node.js 22 e npm, na raiz do repositório:

```sh
npm ci
npm run dev
```

O servidor escuta na porta 4173 (ou `PORT`). Abra `/` para entrar ou `/?demo=1` para demonstração sem sessão prévia. `npm run build` gera `build/assets/www/` com JavaScript empacotado, estilos, imagens, fontes, HLS.js e mpegts.js locais, sem depender de CDN.

A web usa `fetch` direto e depende do CORS do provedor, das regras de conteúdo misto e dos codecs do navegador. Uma página HTTPS normalmente não pode consultar um painel HTTP. **Não há proxy público**. No APK, a interface vem de uma origem virtual local; o `AppClient` intercepta a rota interna da API e consulta `player_api.php` ou `xmltv.php` fora da thread da interface. A rota separada de wallpapers só aceita a busca de filmes no Cinemeta e a correspondência de IDs no Wikidata por HTTPS. O vídeo usa `MediaPlayer` e `TextureView` nativos, sem depender de CORS. Codecs, formatos e suporte a busca também dependem do aparelho e do servidor.

### Montar o APK localmente

Pré-requisitos: JDK 17, Android SDK com `ANDROID_HOME` definido, `sdkmanager` no PATH e Node.js 22. O projeto inclui Gradle Wrapper 8.14.3, Android Gradle Plugin 8.10.1 e usa `compileSdk`/`targetSdk` 35, `minSdk` 24.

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
- A suíte Playwright usa FFmpeg no PATH, um painel simulado e arquivos de mídia gerados durante o teste. Verifica abertura, marca tipográfica, login fixo, QR Code no celular e na TV, usuários, carregamento, navegação, mesma imagem entre Hero e detalhes com painéis e catálogo externo simulados, rejeição de pôsteres, títulos com etiquetas e respostas atrasadas, proporções em várias telas, toque longo, Enter, atualização após três dias, prévia e guia, marcas nos quatro cantos em sinais 4:3 e 16:9, tela 20:9 e posição dos controles, busca temporal, áudio, pausa, troca de canais e limpeza. Os casos HLS e TS exigem suporte H.264/AAC no navegador.
- `test-android.sh` compila as classes principais e verifica o enquadramento, a seleção de aparelhos para o QR Code e os destinos HTTP na JVM. `test-device.sh` requer um **emulador de teste limpo**, ADB e FFmpeg com `libx264`. Gera um MP4 4:3 e um sinal de TV na mesma proporção com marcas nos quatro cantos e instala os APKs de teste para exercitar WebView, toque no QR com a abertura externa interceptada, conexão ao painel local sem CORS, OK longo do controle, reprodução nativa, captura dos quatro cantos na prévia e no canal expandido, aspecto original manual, retorno à prévia, sessão, cache, logout e reentrada por Usuários. O painel e o vídeo sintéticos não fazem parte do APK de uso.
- O [workflow](.github/workflows/android.yml) separa montagem do APK, testes de interface e instrumentação em emulador Android 15. É acionado por push com alteração não limitada a Markdown, ou manualmente quando o workflow estiver na branch padrão. Para homologação, teste também com seu painel autorizado e o controle e codecs do aparelho de destino.

### Organização

- `web/js/api/`: cliente Xtream, provedor, normalização e catálogo de demonstração.
- `web/js/core/`: armazenamento, cache, rotas, DOM e navegação por foco.
- `web/js/screens/` e `web/js/ui/`: telas, cards, grades, busca, integração de reprodução e controles.
- `web/css/` e `web/assets/`: estilos e recursos visuais da interface. Licenças de fontes em `web/assets/fonts/`; licença do saxes em `web/assets/licenses/`; licenças de xmlchars e das bibliotecas de mídia copiadas pelo build para `vendor/`.
- `app/src/main/`: manifesto, recursos Android, Activity, WebView local, sessão e reprodução nativa.
- `tests/`, `app/src/androidTest/`, `scripts/` e `.github/workflows/`: verificações e automação. Somente APKs assinados de distribuição ficam em `downloads/`. Os demais binários, o APK de origem e as chaves ficam fora do Git.
