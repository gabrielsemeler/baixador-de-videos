# Baixador de Vídeos (nosso) — v1.5.1

Extensão de Chrome feita por nós, código aberto nesta pasta, para baixar
vídeos que você tem direito de baixar (seus uploads, seu material,
conteúdo liberado para download).

## O que ela faz

- Ao clicar no ícone, procura vídeos na página aberta: elemento `<video>`,
  links diretos e o stream que o player já carregou.
- **Arquivo direto** (MP4/WebM/MOV e áudio MP3/WAV/M4A/OGG/FLAC/AAC):
  baixa pelo gerenciador do Chrome,
  perguntando onde salvar.
- **Stream HLS** (.m3u8, o formato da maioria dos players): baixa os
  pedaços na maior qualidade e junta num arquivo só (.ts ou .mp4),
  dentro do seu navegador.
- **Baixar só o áudio**: em vídeo detectado, extrai a trilha de áudio
  dentro do navegador e salva como WAV (sem servidor, sem biblioteca
  externa). Vídeo longo gera WAV grande.
- **Detecção automática (opcional)**: interruptor no popup que mostra
  uma bolinha no ícone com quantas mídias a página tem (o título do
  ícone detalha vídeos x áudios). Desligado por padrão; ligar pede
  permissão para todos os sites, só para contar mídia.
- **Não** quebra DRM nem vídeo criptografado: detecta e avisa.
- **Não** baixa DASH nesta versão (geralmente é vídeo protegido).

## Segurança (por que ela é diferente do ZIP do reel)

- Só 3 permissões: `activeTab` (a aba onde você clicou), `scripting`
  (rodar o detector nessa aba) e `downloads` (salvar o arquivo).
- Sem permissão para "todos os sites" por padrão: ela não enxerga
  nenhuma página até você clicar no ícone nela. A única exceção é a
  detecção automática, que você liga no popup e pode desligar quando
  quiser (desligar devolve a permissão).
- Nenhum servidor externo, nenhuma telemetria, nenhum código remoto,
  nenhum `eval`. A única rede que ela usa é buscar o próprio vídeo.
- Não lê cookie, senha, formulário nem texto da página.
- Todo o código está legível nesta pasta: `manifest.json`, `popup.js`,
  `content.js`. Nada minificado.

## Instalar (perfil isolado primeiro)

1. Abra um Chrome/perfil separado do principal (não o Chrome A do
   governo/Hotmart) para o primeiro teste.
2. Vá em `chrome://extensions` e ligue o **Modo do desenvolvedor**
   (canto superior direito).
3. Clique em **Carregar sem compactação** e escolha esta pasta
   (`extensao-baixador`, a que contém o `manifest.json`).
4. Fixe o ícone na barra (peça de quebra-cabeça → alfinete).

## Usar

1. Abra a página do vídeo e **dê play** (o stream só aparece depois
   que o player carrega).
2. Clique no ícone da extensão.
3. Clique em **Baixar** no vídeo certo. Em HLS, não feche a aba até
   terminar; o progresso aparece no popup.

## Limites conhecidos da v1

- Vídeo muito longo em HLS junta tudo na memória antes de salvar;
  aulas de horas podem pesar. Se travar, me avise que eu faço a v2
  salvando em partes.
- Stream com áudio separado do vídeo pode sair sem som (o popup avisa).
- Arquivo direto com proteção anti-hotlink pode falhar no download do
  Chrome; o HLS não tem esse problema porque baixa de dentro da página.
- Páginas internas do Chrome (`chrome://`) não podem ser lidas por
  nenhuma extensão — bloqueio do próprio Chrome.

## Changelog

- 1.5.1 (22/12/2026): lista da detecção por rede guardada na sessão
  do Chrome; antes ficava só na memória e sumia quando o Chrome
  desligava o serviço de fundo (~30s parado).
- 1.5.0 (22/12/2026): detecção por rede opcional (interruptor no
  popup, desligado por padrão): fareja endereços de mídia HLS/DASH/
  arquivo que a página pede, capturando stream escondido pelo player
  (demo Hotmart do reel). Permissão webRequest + todos os sites só ao
  ligar; só endereço de mídia por aba, na memória, nada sai do Chrome.
  YouTube continua fora: streaming MediaSource sem arquivo único.
- 1.4.7 (22/12/2026): mídia blob do player é lida no mundo principal
  da página via ponte postMessage (do mundo isolado dava "Failed to
  fetch", prints do Gabriel 21:16). Player MediaSource (streaming sem
  arquivo único) é detectado e explicado no erro.
- 1.4.6 (22/12/2026): retorno null do executeScript é o normal para
  função assíncrona, não página antiga (diagnóstico errado na 1.4.4,
  print do Gabriel 21:14 na 1.4.5 após F5). Popup espera a mensagem
  de resultado e erro assíncrono da página aparece no popup.
- 1.4.5 (22/12/2026): o tratador de download no serviço de fundo, que
  a 1.4.4 anunciou mas não incluiu (troca de texto não casou).
- 1.4.4 (22/12/2026): quem baixa é o serviço de fundo, avisado por
  mensagem; o retorno do executeScript vinha null na página real e o
  popup quebrava lendo a URL do blob (print do Gabriel, 21:11).
  Página com injeção antiga: reinjeta e tenta de novo, senão pede F5.
- 1.4.3 (22/12/2026): download de verdade pela API chrome.downloads,
  com janela de salvar e confirmação de conclusão do Chrome. Antes o
  clique automático era bloqueado sem avisar e o botão dizia "Baixado"
  sem arquivo nenhum chegar (print do Gabriel, 22/12 21:08).
- 1.4.2 (22/12/2026): corrige a bolinha que não aparecia (serviço de
  fundo quebrava sem a permissão "tabs") e injeta o detector na aba já
  aberta ao ligar a detecção automática, sem precisar recarregar.
- 1.4.1 (22/12/2026): popup confirma o fim do download e onde o arquivo
  foi parar (pasta Downloads), sem depender da mensagem de progresso.
- 1.4.0 (22/12/2026): atualização via GitHub — popup consulta a versão
  publicada, `atualizar.bat` baixa o código novo (git pull) e o botão
  "Recarregar extensão" relê a pasta sem abrir chrome://extensions.
- 1.3.0 (22/12/2026): botão "Baixar só o áudio" (WAV extraído no
  navegador) e detecção automática opcional com bolinha/contador.
- 1.2.1 (22/12/2026): popup mostra a versão instalada no rodapé.
- 1.2.0 (22/12/2026): detecta mídia `blob:` já carregada pelo player
  (áudio/vídeo sem endereço direto) e salva com a extensão do tipo real.
- 1.1.0 (22/12/2026): detecta também áudio (elemento `<audio>`, MP3/WAV/
  M4A/OGG/FLAC/AAC, og:audio) e HLS só de áudio salva como .aac.
- 1.0.0 (22/12/2026): primeira versão. Detecção MP4/WebM/MOV/HLS/DASH,
  download direto e HLS com maior qualidade, recusa de criptografado.

## Atualizar para uma versão nova (GitHub)

Repositório: https://github.com/gabrielsemeler/baixador-de-videos

Instalação única a partir do GitHub:

1. `git clone https://github.com/gabrielsemeler/baixador-de-videos.git`
2. Rode `atualizar.bat` uma vez dentro da pasta (cria os ícones).
3. Em `chrome://extensions`, **Carregar expandida** escolhendo essa pasta.

Atualizar depois é um clique duplo + um clique:

1. No popup, **Verificar atualização** diz se tem versão nova.
2. Rode `atualizar.bat` na pasta (baixa o código novo do GitHub).
3. No popup, **Recarregar extensão** relê a pasta já atualizada.
4. Confira a versão no rodapé do popup.

Extensão carregada sem compactação não se atualiza sozinha pela internet
(o Chrome só faz isso com extensão da Chrome Web Store), e ela nunca
executa código baixado: quem baixa é o `git pull`, você vê o que mudou
no GitHub antes de recarregar.
