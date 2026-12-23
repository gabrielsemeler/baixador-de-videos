// Serviço de fundo: só cuida da bolinha (badge) no ícone quando a
// detecção automática está ligada. Recebe a contagem da aba e mostra
// o total; o título do ícone detalha vídeos x áudios.
"use strict";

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
