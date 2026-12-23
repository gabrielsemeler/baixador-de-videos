// Serviço de fundo: só cuida da bolinha (badge) no ícone quando a
// detecção automática está ligada. Recebe a contagem da aba e mostra
// o total; o título do ícone detalha vídeos x áudios.
"use strict";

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
  chrome.action.setBadgeBackgroundColor({ tabId, color: "#1565d8" });
  chrome.action.setBadgeText({ tabId, text: total ? String(Math.min(total, 99)) : "" });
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
