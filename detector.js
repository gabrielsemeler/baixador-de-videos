// Detector automático (opcional, desligado por padrão).
//
// Só roda se você ligar "Detecção automática" no popup e aceitar a
// permissão para todos os sites. Ele apenas CONTA quantos vídeos e
// áudios a página carregou e avisa o ícone (a bolinha com o número).
// Não baixa nada, não lê texto/formulário e não envia nada para fora:
// a contagem fica dentro do seu Chrome.
"use strict";

(function () {
  let last = "";
  function contar() {
    try {
      const { items } = globalThis.BaixadorVideos.scan();
      const videos = items.filter((i) => i.mediaType === "video").length;
      const audios = items.filter((i) => i.mediaType === "audio").length;
      const total = items.length;
      const key = `${videos}/${audios}/${total}`;
      if (key === last) return;
      last = key;
      chrome.runtime.sendMessage({ type: "baixador-contagem", videos, audios, total });
    } catch {
      /* página sem acesso: ignora */
    }
  }
  contar();
  setInterval(contar, 3000);
  new MutationObserver(() => contar()).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
