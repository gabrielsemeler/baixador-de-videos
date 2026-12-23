// Serviço de fundo: só cuida da bolinha (badge) no ícone quando a
// detecção automática está ligada. Recebe a contagem da aba e mostra
// o total; o título do ícone detalha vídeos x áudios.
"use strict";

// Detecção por rede (opcional, desligada por padrão): quando o usuário
// liga o interruptor no popup, a extensão passa a enxergar os endereços
// de mídia que a página pede (HLS/DASH/arquivo), mesmo escondidos pelo
// player — é assim que extensões "pega-tudo" acham o stream da Hotmart.
// Só guarda endereço de mídia por aba, na memória; nada sai do Chrome,
// nenhum conteúdo de página/formulário é lido. Desligar remove a
// permissão e o farejador para na hora.
const redePorAba = new Map();
const contagemPagina = new Map();

// O Chrome desliga o serviço de fundo após ~30s parado; sem guardar a
// lista, a captura sumia antes de o usuário abrir o popup. A lista
// fica na sessão do Chrome: sobrevive ao desligamento do serviço e
// apaga ao fechar o Chrome.
let redePronta = Promise.resolve();
if (chrome.storage && chrome.storage.session) {
  redePronta = chrome.storage.session.get("redePorAba").then((data) => {
    const salvo = data && data.redePorAba;
    if (salvo) for (const [tabId, items] of Object.entries(salvo)) {
      redePorAba.set(Number(tabId), items);
    }
  }).catch(() => {});
}
function guardarRede() {
  if (!chrome.storage || !chrome.storage.session) return;
  chrome.storage.session.set({ redePorAba: Object.fromEntries(redePorAba) }).catch(() => {});
}

function classificarRede(url) {
  let path;
  try { path = new URL(url).pathname.toLowerCase(); } catch (e) { return null; }
  if (path.endsWith(".m3u8")) return { kind: "hls", mediaType: "video" };
  if (path.endsWith(".mpd")) return { kind: "dash", mediaType: "video" };
  if (/\.(mp4|webm|mov|m4v)$/.test(path)) return { kind: "file", mediaType: "video" };
  if (/\.(mp3|wav|m4a|ogg|oga|flac|aac)$/.test(path)) return { kind: "file", mediaType: "audio" };
  return null;
}

function atualizarBolinha(tabId) {
  const rede = (redePorAba.get(tabId) || []).length;
  const pagina = contagemPagina.get(tabId) || 0;
  const total = Math.max(rede, pagina);
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#1565d8" });
  chrome.action.setBadgeText({ tabId, text: total ? String(Math.min(total, 99)) : "" });
}

function aoPedirRede(details) {
  if (details.tabId < 0) return;
  if (details.type === "main_frame") {
    redePorAba.delete(details.tabId);
    guardarRede();
    contagemPagina.delete(details.tabId);
    atualizarBolinha(details.tabId);
    return;
  }
  const classe = classificarRede(details.url);
  if (!classe) return;
  const lista = redePorAba.get(details.tabId) || [];
  if (lista.some((i) => i.url === details.url)) return;
  let nome = "midia-da-rede";
  try { nome = decodeURIComponent(new URL(details.url).pathname.split("/").pop()) || nome; } catch (e) {}
  lista.push({ url: details.url, kind: classe.kind, mediaType: classe.mediaType, name: nome, viaRede: true });
  redePorAba.set(details.tabId, lista.slice(-50));
  guardarRede();
  atualizarBolinha(details.tabId);
}

let farejando = false;
async function sincronizarFarejador() {
  if (!chrome.webRequest || !chrome.permissions) return;
  const tem = await chrome.permissions.contains({
    permissions: ["webRequest"], origins: ["<all_urls>"],
  }).catch(() => false);
  if (tem && !farejando) {
    chrome.webRequest.onBeforeRequest.addListener(aoPedirRede, { urls: ["<all_urls>"] });
    farejando = true;
  } else if (!tem && farejando) {
    chrome.webRequest.onBeforeRequest.removeListener(aoPedirRede);
    farejando = false;
    redePorAba.clear();
    guardarRede();
  }
}
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(sincronizarFarejador);
  chrome.permissions.onRemoved.addListener(sincronizarFarejador);
}
sincronizarFarejador();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== "listar-rede") return;
  redePronta.then(() => {
    sendResponse({ items: redePorAba.get(msg.tabId) || [], farejando });
  });
  return true;
});

// Download de mídia já montada na página (blob/HLS/áudio): a página
// manda a URL do blob, o fundo baixa pela API oficial com janela de
// salvar e avisa o popup quando o Chrome confirmar a conclusão.
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "salvar-download") return;
  chrome.downloads.download(
    { url: msg.objectUrl, filename: msg.filename, saveAs: true },
    (id) => {
      const avisar = (ok, error) => {
        try {
          chrome.runtime.sendMessage({
            type: "salvar-resultado", ok, filename: msg.filename, error: error || null,
          });
        } catch (e) {}
      };
      if (chrome.runtime.lastError || id === undefined) {
        avisar(false, (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
          "Download cancelado na janela de salvar.");
        return;
      }
      const listener = (delta) => {
        if (delta.id !== id || !delta.state) return;
        if (delta.state.current === "complete") {
          chrome.downloads.onChanged.removeListener(listener);
          avisar(true);
        } else if (delta.state.current === "interrupted") {
          chrome.downloads.onChanged.removeListener(listener);
          avisar(false, "O Chrome interrompeu o download. Veja em Ctrl+J o motivo.");
        }
      };
      chrome.downloads.onChanged.addListener(listener);
    }
  );
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== "baixador-contagem") return;
  const tabId = sender.tab && sender.tab.id;
  if (!tabId) return;
  const total = msg.total || 0;
  contagemPagina.set(tabId, total);
  atualizarBolinha(tabId);
  chrome.action.setTitle({
    tabId,
    title: total
      ? `Baixador de Vídeos — ${msg.videos} vídeo(s), ${msg.audios} áudio(s) nesta página`
      : "Baixador de Vídeos (nosso)",
  });
});

// Sem a permissão "tabs" (de propósito, para não enxergar suas abas),
// chrome.tabs pode não existir: protege para o serviço não quebrar.
// A contagem se corrige sozinha quando o detector roda na página nova.
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status === "loading") {
      chrome.action.setBadgeText({ tabId, text: "" });
    }
  });
}
