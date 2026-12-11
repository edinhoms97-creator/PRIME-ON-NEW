/**
 * demo.js — catálogo de demonstração.
 *
 * Serve para navegar pelo app sem credenciais (primeiro contato, testes de
 * layout e do player). Tem a mesma forma dos modelos normalizados do
 * XtreamClient, então trocar para o provedor real não muda nenhuma tela.
 */
const IMG = './assets/img/';

const chan = (id, num, name, logo, catId, epg, pct) => ({
  id: String(id), num, name, logo: logo || '', catId, epgChannelId: null,
  epg: { title: epg, start: null, end: null, progress: pct },
});

const liveCategories = [
  { id: 'all', name: 'TODOS OS CANAIS' },
  { id: 'fav', name: 'FAVORITOS' },
  { id: 'sports', name: 'ESPORTES' },
  { id: 'movies', name: 'FILMES & SÉRIES' },
  { id: 'news', name: 'NOTÍCIAS' },
  { id: 'docs', name: 'DOCUMENTÁRIOS' },
  { id: 'open', name: 'ABERTOS' },
];

const channels = [
  chan(1, 1, 'TV GLOBO HD', IMG + 'logo-tv-globo.png', 'open', 'Jornal Nacional', 0.42),
  chan(2, 2, 'ESPN', IMG + 'logo-espn.png', 'sports', 'SportsCenter', 0.61),
  chan(3, 3, 'CNN BRASIL', IMG + 'logo-cnn-brasil.png', 'news', 'CNN 360°', 0.28),
  chan(4, 4, 'TNT BRASIL', IMG + 'logo-tnt.png', 'movies', 'Horizonte — 20h30', 0.15),
  chan(5, 5, 'DISCOVERY', IMG + 'logo-discovery.png', 'docs', 'Caçadores de Ouro', 0.73),
  chan(6, 6, 'HBO', IMG + 'logo-hbo.png', 'movies', 'A Casa do Dragão', 0.55),
  chan(7, 7, 'WARNER', IMG + 'logo-warner.png', 'movies', 'The Big Bang Theory', 0.34),
  chan(8, 8, 'AXN', IMG + 'logo-axn.png', 'movies', 'S.W.A.T.', 0.66),
  chan(9, 9, 'HISTORY', IMG + 'logo-history.png', 'docs', 'Trator Brothers', 0.22),
  chan(10, 10, 'NAT GEO', IMG + 'logo-natgeo.png', 'docs', 'Segredos do Egito', 0.48),
  chan(11, 11, 'SONY', IMG + 'logo-sony.png', 'movies', 'Jornal Sony', 0.5),
  chan(12, 12, 'TELECINE', IMG + 'logo-telecine.png', 'movies', 'Especial Telecine', 0.18),
  chan(13, 13, 'GNT', IMG + 'logo-gnt.png', 'open', 'Jornal Nacional', 0.4),
  chan(14, 14, 'MULTISHOW', IMG + 'logo-multishow.png', 'open', 'Munal Multishow', 0.31),
  chan(15, 15, 'MTV', IMG + 'logo-mtv.png', 'open', 'Jornal • MTV', 0.27),
  chan(16, 16, 'SPORTV', null, 'sports', 'Rodada ao Vivo', 0.58),
  chan(17, 17, 'PREMIERE', null, 'sports', 'Futebol ao Vivo', 0.44),
  chan(18, 18, 'FOX SPORTS', null, 'sports', 'Central Fox', 0.62),
  chan(19, 19, 'BAND', null, 'open', 'Jornal da Band', 0.36),
  chan(20, 20, 'RECORD', null, 'open', 'Jornal da Record', 0.5),
  chan(21, 21, 'SBT', null, 'open', 'SBT Brasil', 0.21),
  chan(22, 22, 'CULTURA', null, 'open', 'Roda Viva', 0.75),
  chan(23, 23, 'TV BRASIL', null, 'open', 'Repórter Brasil', 0.12),
  chan(24, 24, 'GAZETA', null, 'open', 'Gazeta News', 0.47),
  chan(25, 25, 'FUTURA', null, 'docs', 'Conexões', 0.33),
  chan(26, 26, 'CANAL BRASIL', null, 'docs', 'Documento Brasil', 0.69),
  chan(27, 27, 'FILM&ARTS', null, 'docs', 'Grandes Diretores', 0.25),
  chan(28, 28, 'ANIMAL PLANET', null, 'docs', 'Vida Selvagem', 0.53),
  chan(29, 29, 'BLOOMBERG', null, 'news', 'Mercados Agora', 0.38),
  chan(30, 30, 'GLOBO NEWS', null, 'news', 'Em Pauta', 0.57),
  chan(31, 31, 'BAND NEWS', null, 'news', 'BandNews Documento', 0.2),
  chan(32, 32, 'BBC NEWS', null, 'news', 'World News', 0.64),
  chan(33, 33, 'SKY NEWS', null, 'news', 'The Daily Brief', 0.41),
  chan(34, 34, 'CINEMAX', null, 'movies', 'Sessão Cinemax', 0.29),
  chan(35, 35, 'PARAMOUNT', null, 'movies', 'Paramount Cinema', 0.72),
  chan(36, 36, 'UNIVERSAL', null, 'movies', 'Universal Series', 0.16),
  chan(37, 37, 'STAR CHANNEL', null, 'movies', 'Star Sessions', 0.49),
  chan(38, 38, 'COMEDY CENTRAL', null, 'movies', 'Stand Up Night', 0.6),
  chan(39, 39, 'CARTOON', null, 'movies', 'Desenhos Clássicos', 0.35),
  chan(40, 40, 'NICK', null, 'movies', 'Nickelodeon Club', 0.68),
];

/* --------------------------------------------------------------- filmes -- */
const vodCategories = [
  { id: 'all', name: 'TODOS OS FILMES' },
  { id: 'watchlist', name: 'WATCH LIST' },
  { id: 'launches', name: 'LANÇAMENTOS' },
  { id: 'action', name: 'AÇÃO' },
  { id: 'suspense', name: 'SUSPENSE' },
  { id: 'scifi', name: 'FICÇÃO CIENTÍFICA' },
  { id: 'drama', name: 'DRAMA' },
  { id: 'comedy', name: 'COMÉDIA' },
];

const M = (id, title, poster, year, rating, genre, catId, plot, duration, launch = false) => ({
  id: String(id), title, poster: IMG + poster, year, rating, genre, catId, plot,
  duration, launch, badge: null, ext: 'mp4', streamId: String(id),
});

const movies = [
  M(101, 'SOMBRA DA NOITE', 'poster-sombra-da-noite.jpg', '2024', 7.8, 'Suspense', 'suspense',
    'Um detetive aposentado volta às ruas para resolver uma série de crimes que parecem ligados ao seu próprio passado.', '1h 52min', true),
  M(102, 'HORIZONTE', 'poster-horizonte.jpg', '2024', 8.9, 'Ficção Científica', 'scifi',
    'Em um futuro distante, a descoberta de uma antiga tecnologia muda para sempre o destino da humanidade.', '2h 15min', true),
  M(103, 'O CONFRONTO', 'poster-o-confronto.jpg', '2024', 7.8, 'Ação', 'action',
    'Dois irmãos em lados opostos da lei se reencontram na noite mais longa de suas vidas.', '1h 48min', true),
  M(104, 'SILÊNCIO ABSOLUTO', 'poster-silencio-absoluto.jpg', '2023', 7.8, 'Suspense', 'suspense',
    'Uma tradutora isolada em uma casa de campo descobre que o silêncio pode esconder mais do que qualquer palavra.', '1h 39min'),
  M(105, 'FRAGMENTOS', 'poster-fragmentos.jpg', '2023', 7.8, 'Drama', 'drama',
    'Depois de um acidente, uma mulher tenta reconstruir a memória — e a própria identidade — a partir de fragmentos do cotidiano.', '2h 04min'),
  M(106, 'VELOCIDADE MÁXIMA', 'poster-velocidade-maxima.jpg', '2024', 7.8, 'Ação', 'action',
    'Um piloto de testes é contratado para atravessar a cidade em uma noite e entregar algo que ninguém pode ver.', '1h 44min', true),
  M(107, 'O CÍRCULO', 'poster-o-circulo.jpg', '2023', 7.5, 'Ficção Científica', 'scifi',
    'Uma analista descobre que o sistema que ela ajudou a criar começou a tomar decisões por conta própria.', '1h 57min'),
  M(108, 'ÚLTIMO SUSPIRO', 'poster-ultimo-suspiro.jpg', '2023', 7.2, 'Drama', 'drama',
    'Um músico em fim de carreira aceita uma última turnê e reencontra tudo o que deixou para trás.', '1h 46min'),
  M(109, 'O SILÊNCIO DAS PEDRAS', 'gen-movie-0.jpg', '2022', 7.1, 'Drama', 'drama',
    'Uma vila inteira desaparece durante a noite e o único testemunho vem de quem nunca falou.', '1h 58min'),
  M(110, 'NOITE SEM FIM', 'gen-movie-1.jpg', '2023', 6.9, 'Suspense', 'suspense',
    'Um plantão de emergência se transforma em pesadelo quando a cidade perde contato com o mundo.', '1h 41min'),
  M(111, 'A ÚLTIMA PONTE', 'gen-movie-2.jpg', '2024', 7.4, 'Ação', 'action',
    'Uma engenheira precisa atravessar uma ponte condenada para salvar a filha do outro lado do rio.', '1h 50min', true),
  M(112, 'CÓDIGO ZERO', 'gen-movie-3.jpg', '2024', 7.6, 'Ficção Científica', 'scifi',
    'A primeira inteligência artificial consciente pede asilo — e escolhe um advogado qualquer para defendê-la.', '2h 02min', true),
  M(113, 'TERRA DE NINGUÉM', 'gen-movie-4.jpg', '2022', 6.8, 'Drama', 'drama',
    'Duas famílias dividem a mesma terra seca até que a água desaparece.', '1h 47min'),
  M(114, 'O PREÇO DO SILÊNCIO', 'gen-movie-5.jpg', '2023', 7.3, 'Suspense', 'suspense',
    'Uma jornalista recebe documentos que podem derrubar o governo — e a própria família.', '2h 08min'),
  M(115, 'LINHA DE FUGA', 'gen-movie-6.jpg', '2024', 7.0, 'Ação', 'action',
    'Um ex-agente acorda em um trem sem saber como chegou ali, com um único bilhete no bolso.', '1h 36min', true),
  M(116, 'ESTAÇÃO ÓRBITA', 'gen-movie-7.jpg', '2023', 7.9, 'Ficção Científica', 'scifi',
    'A última equipe de uma estação orbital descobre que o sinal recebido da Terra não é humano.', '2h 11min', true),
  M(117, 'SOMBRA DO PASSADO', 'gen-movie-8.jpg', '2021', 6.7, 'Drama', 'drama',
    'Um fotógrafo revisita as imagens que fez durante a guerra e encontra uma história que não lembrava ter vivido.', '1h 55min'),
  M(118, 'O DÉCIMO DIA', 'gen-movie-9.jpg', '2022', 6.9, 'Suspense', 'suspense',
    'Dez dias separam um homem da verdade sobre o desaparecimento do filho.', '1h 43min'),
  M(119, 'VENTO NORTE', 'gen-movie-10.jpg', '2023', 7.2, 'Drama', 'drama',
    'Uma família de pescadores enfrenta a temporada mais dura de sua história.', '1h 49min'),
  M(120, 'A CIDADE VAZIA', 'gen-movie-11.jpg', '2024', 7.5, 'Ficção Científica', 'scifi',
    'Às seis da manhã, todos os habitantes de uma metrópole desaparecem — menos um.', '1h 51min', true),
  M(121, 'PROTOCOLO 7', 'gen-movie-12.jpg', '2024', 7.1, 'Ação', 'action',
    'Uma equipe de resgate tem sete minutos para sair de um prédio que não deveria existir.', '1h 38min', true),
  M(122, 'O HERDEIRO', 'gen-movie-13.jpg', '2022', 6.6, 'Drama', 'drama',
    'Um testamento inesperado coloca três estranhos dentro da mesma casa.', '1h 52min'),
  M(123, 'MARÉ ALTA', 'gen-movie-14.jpg', '2023', 6.8, 'Suspense', 'suspense',
    'Uma ilha, duas irmãs e uma maré que sobe mais rápido do que deveria.', '1h 40min'),
  M(124, 'ENTRE DOIS RIOS', 'gen-movie-15.jpg', '2021', 7.0, 'Drama', 'drama',
    'Um médico volta à cidade natal e descobre que a ponte que construiu separou dois mundos.', '2h 00min'),
  M(125, 'A HORA MORTA', 'gen-movie-16.jpg', '2024', 6.5, 'Comédia', 'comedy',
    'Um apresentador de rádio noturno tenta salvar o emprego com o programa mais improvável da sua carreira.', '1h 35min', true),
  M(126, 'MEMÓRIA FALSA', 'gen-movie-17.jpg', '2023', 7.7, 'Ficção Científica', 'scifi',
    'Uma empresa vende lembranças perfeitas. O problema é quando uma delas começa a se repetir na vida real.', '2h 06min'),
  M(127, 'O CAÇADOR', 'gen-movie-18.jpg', '2022', 6.9, 'Ação', 'action',
    'Um rastreador solitário é contratado para encontrar alguém que não quer ser encontrado.', '1h 45min'),
  M(128, 'DEPOIS DO FIM', 'gen-movie-19.jpg', '2024', 7.3, 'Comédia', 'comedy',
    'Dois desconhecidos dividem o último apartamento disponível em uma cidade que já não tem mais nada.', '1h 42min', true),
];

// os pôsteres recortados das referências já trazem badge IMDb e título na arte
movies.forEach((m) => { if (/\/poster-(sombra-da-noite|horizonte|o-confronto|silencio-absoluto|fragmentos|velocidade-maxima|o-circulo|ultimo-suspiro)\.jpg/.test(m.poster)) m.baked = true; });

/* -------------------------------------------------------------- séries --- */
const seriesCategories = [
  { id: 'all', name: 'TODAS AS SÉRIES' },
  { id: 'watchlist', name: 'WATCH LIST' },
  { id: 'launches', name: 'LANÇAMENTOS' },
  { id: 'drama', name: 'DRAMA' },
  { id: 'suspense', name: 'SUSPENSE' },
  { id: 'scifi', name: 'FICÇÃO CIENTÍFICA' },
  { id: 'animation', name: 'ANIMAÇÃO' },
  { id: 'docs', name: 'DOCUMENTÁRIOS' },
];

const EP_TITLES = ['O primeiro sinal', 'Depois da chuva', 'O que ficou para trás', 'Sem sinal', 'A outra margem', 'Tudo o que sabemos', 'A última porta', 'Ninguém está sozinho'];

function makeEpisodes(seriesId, seasons, perSeason) {
  const out = [];
  for (let s = 1; s <= seasons; s += 1) {
    for (let e = 1; e <= perSeason; e += 1) {
      out.push({
        id: Number(seriesId) * 1000 + s * 100 + e,
        season: s,
        ep: e,
        title: EP_TITLES[(e - 1 + s) % EP_TITLES.length],
        duration: `${42 + ((e * 3) % 12)}min`,
        plot: 'A tensão aumenta quando uma descoberta muda o rumo das investigações e obriga todos a escolherem um lado.',
        still: '',
        rating: 0,
        ext: 'mp4',
      });
    }
  }
  return out;
}

const S = (id, title, poster, year, rating, genre, catId, plot, seasons, perSeason = 8, launch = false) => ({
  id: String(id), title, poster: IMG + poster, backdrop: '', plot, year, rating, genre, catId,
  lastModified: null, launch, seasons: Array.from({ length: seasons }, (_, i) => i + 1),
  episodes: makeEpisodes(id, seasons, perSeason).map((e) => ({ ...e, still: IMG + poster.replace('poster-', 'still-').replace('.jpg', '') + '.jpg' })),
});

const series = [
  S(201, 'CIDADE ESCURA', 'poster-cidade-escura.jpg', '2024', 8.7, 'Drama', 'drama',
    'Uma cidade industrial vive sob o peso de um segredo coletivo que ninguém ousa contar.', 2, 8, true),
  S(202, 'ECLIPSE', 'poster-eclipse.jpg', '2024', 8.9, 'Ficção Científica', 'scifi',
    'Durante um eclipse de sete dias, as regras do mundo deixam de valer para um pequeno grupo de sobreviventes.', 2, 8, true),
  S(203, 'O ÚLTIMO REINO', 'poster-o-ultimo-reino.jpg', '2023', 8.5, 'Drama', 'drama',
    'O herdeiro de um reino em ruínas tenta reunir os aliados do pai antes que o inverno chegue.', 3, 8),
  S(204, 'A REDE', 'poster-a-rede.jpg', '2023', 8.1, 'Suspense', 'suspense',
    'Um analista de dados descobre uma rede de influência que opera dentro do governo — e fora dele.', 1, 8),
  S(205, 'INTRUSOS', 'poster-intrusos.jpg', '2024', 8.3, 'Suspense', 'suspense',
    'Uma família se muda para uma casa isolada e começa a perceber que não está sozinha.', 1, 8, true),
  S(206, 'SUSSURROS', 'poster-sussurros.jpg', '2023', 7.9, 'Drama', 'drama',
    'Três irmãs dividem a herança de um pai que nunca contou a verdade sobre a família.', 2, 8),
  S(207, 'ALÉM DA TERRA', 'poster-alem-da-terra.jpg', '2024', 8.6, 'Ficção Científica', 'scifi',
    'A primeira colônia humana em outro planeta recebe uma mensagem enviada da Terra — 40 anos depois do fim.', 1, 8, true),
  S(208, 'FRONTEIRAS', 'poster-fronteiras.jpg', '2022', 7.8, 'Drama', 'drama',
    'Em uma região disputada por dois países, uma família tenta manter a fazenda e a própria história.', 3, 8),
  S(209, 'TERRA FRIA', 'poster-terra-fria.jpg', '2023', 8.2, 'Suspense', 'suspense',
    'Um investigador enviado ao extremo norte descobre que o crime que veio resolver já foi resolvido há vinte anos.', 2, 8),
  S(210, 'OPERAÇÃO', 'poster-operacao.jpg', '2022', 7.7, 'Suspense', 'suspense',
    'Uma equipe de inteligência precisa impedir um ataque sem saber quem, dentro do próprio grupo, está do outro lado.', 2, 8),
  S(211, 'O ACORDO', 'gen-series-0.jpg', '2024', 7.6, 'Drama', 'drama',
    'Dois advogados rivais fazem um pacto que vai durar mais do que qualquer um dos dois esperava.', 1, 8, true),
  S(212, 'VALE SOMBRIO', 'gen-series-1.jpg', '2023', 7.4, 'Suspense', 'suspense',
    'Uma vila no fundo de um vale guarda um segredo desde a época da mineração.', 2, 8),
  S(213, 'SETOR 9', 'gen-series-2.jpg', '2024', 7.8, 'Ficção Científica', 'scifi',
    'No setor onde as leis não chegam, uma policial tenta manter a ordem com as próprias regras.', 1, 8, true),
  S(214, 'A HERANÇA', 'gen-series-3.jpg', '2022', 7.2, 'Drama', 'drama',
    'Uma fazenda, três irmãos e um testamento que ninguém quer abrir.', 2, 8),
  S(215, 'NOITES DE VIDRO', 'gen-series-4.jpg', '2023', 7.5, 'Suspense', 'suspense',
    'Em uma cidade litorânea, as noites de verão escondem desaparecimentos que ninguém reporta.', 1, 8),
  S(216, 'CÓDIGO VERMELHO', 'gen-series-5.jpg', '2024', 7.9, 'Suspense', 'suspense',
    'Uma equipe de emergência descobre que os acidentes que atende seguem um padrão.', 1, 8, true),
  S(217, 'O BOSQUE', 'gen-series-6.jpg', '2022', 7.0, 'Suspense', 'suspense',
    'Duas crianças entram no bosque e só uma volta — vinte anos depois, ela conta o que aconteceu.', 1, 8),
  S(218, 'PONTA NEGRA', 'gen-series-7.jpg', '2023', 7.3, 'Drama', 'drama',
    'Um repórter volta à cidade natal para cobrir a eleição que pode mudar tudo.', 2, 8),
  S(219, 'A TESTEMUNHA', 'gen-series-8.jpg', '2024', 7.7, 'Suspense', 'suspense',
    'A única testemunha de um crime é uma criança que se recusa a falar.', 1, 8, true),
  S(220, 'IMPÉRIO DE CINZAS', 'gen-series-9.jpg', '2021', 7.4, 'Drama', 'drama',
    'A queda de uma família que construiu — e perdeu — uma cidade inteira.', 3, 8),
  S(221, 'RESSACA', 'gen-series-10.jpg', '2023', 6.9, 'Comédia', 'animation',
    'Um grupo de amigos acorda depois de uma festa e tenta reconstruir a noite que ninguém lembra.', 1, 8),
  S(222, 'COLÔNIA', 'gen-series-11.jpg', '2024', 7.6, 'Ficção Científica', 'scifi',
    'Uma colônia agrícola em Marte enfrenta a primeira colheita — e a primeira sabotagem.', 1, 8, true),
  S(223, 'O FAROL', 'gen-series-12.jpg', '2022', 7.1, 'Documentários', 'docs',
    'A rotina de um faroleiro e a história de naufrágios que o mar nunca devolveu.', 1, 6),
  S(224, 'LINHA VERMELHA', 'gen-series-13.jpg', '2024', 7.5, 'Suspense', 'suspense',
    'Uma linha de trem abandonada volta a funcionar e leva passageiros para um destino que não está no mapa.', 1, 8, true),
];

// pôsteres de série recortados das referências já trazem o badge T1 • 16+
series.forEach((s) => { if (/\/poster-/.test(s.poster)) s.baked = true; });

/* ------------------------------------------------------------- especiais -- */
const featured = [
  {
    key: 'vod:102',
    kind: 'vod',
    id: '102',
    badge: 'FILME ORIGINAL',
    title: 'O ÚLTIMO IMPÉRIO',
    year: '2024',
    cert: '16+',
    duration: '2h 15min',
    genre: 'Ficção Científica / Drama',
    plot: 'Em um futuro distante, a descoberta de uma antiga tecnologia muda para sempre o destino da humanidade.',
    backdrop: IMG + 'hero.jpg',
    poster: IMG + 'poster-horizonte.jpg',
  },
  {
    key: 'vod:101',
    kind: 'vod',
    id: '101',
    badge: 'EM ALTA',
    title: 'SOMBRA DA NOITE',
    year: '2024',
    cert: '16+',
    duration: '1h 52min',
    genre: 'Suspense / Policial',
    plot: 'Um detetive aposentado volta às ruas para resolver uma série de crimes ligados ao seu próprio passado.',
    backdrop: IMG + 'hist-1.jpg',
    poster: IMG + 'poster-sombra-da-noite.jpg',
  },
  {
    key: 'series:201',
    kind: 'series',
    id: '201',
    badge: 'SÉRIE ORIGINAL',
    title: 'CIDADE ESCURA',
    year: '2024',
    cert: '16+',
    duration: '2 temporadas',
    genre: 'Drama / Suspense',
    plot: 'Uma cidade industrial vive sob o peso de um segredo coletivo que ninguém ousa contar.',
    backdrop: IMG + 'still-cidade-escura.jpg',
    poster: IMG + 'poster-cidade-escura.jpg',
  },
  {
    key: 'vod:103',
    kind: 'vod',
    id: '103',
    badge: 'AÇÃO',
    title: 'O CONFRONTO',
    year: '2024',
    cert: '14+',
    duration: '1h 48min',
    genre: 'Ação / Policial',
    plot: 'Dois irmãos em lados opostos da lei se reencontram na noite mais longa de suas vidas.',
    backdrop: IMG + 'hist-2.jpg',
    poster: IMG + 'poster-o-confronto.jpg',
  },
];

const trending = ['sombras-da-noite', 'a-ultima-jornada', 'fora-da-lei', 'conexao', 'terra-gelida', 'o-resgate'];
const trendingItems = trending.map((slug, i) => ({
  key: `vod:${130 + i}`,
  kind: 'vod',
  id: String(130 + i),
  title: ['SOMBRAS DA NOITE', 'A ÚLTIMA JORNADA', 'FORA DA LEI', 'CONEXÃO', 'TERRA GELIDA', 'O RESGATE'][i],
  poster: IMG + `${slug}.jpg`,
  year: ['2024', '2023', '2024', '2023', '2022', '2024'][i],
  rating: [7.9, 8.1, 7.5, 8.3, 7.2, 7.7][i],
  catId: 'suspense',
}));

export const demoCatalog = {
  liveCategories,
  channels,
  vodCategories,
  movies,
  seriesCategories,
  series,
  featured,
  trendingItems,
};
