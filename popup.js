// Popup da extensão. Só roda quando você clica no ícone.
// Permissões usadas: activeTab (a aba aberta), scripting (injetar o
// content.js nessa aba) e downloads (salvar arquivo direto).
// A detecção automática é opcional: só com o seu sim ela pede acesso
// a todos os sites, apenas para contar mídia e mostrar a bolinha.
"use strict";

const statusEl = document.getElementById("status");
const listaEl = document.getElementById("lista");
const progressoEl = document.getElementById("progresso");
const barraFill = document.getElementById("barra-fill");
const progressoTexto = document.getElementById("progresso-texto");

document.querySelector(".rodape").textContent =
  `Versão ${chrome.runtime.getManifest().version} · sem servidor externo · sem rastreamento`;
let tabId = null;
let pageTitle = "";

function fmtBytes(n) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log10(n) / 3));
  return `${(n / 10 ** (3 * i)).toFixed(i ? 1 : 0)} ${u[i]}`;
}

function safeName(text, fallback) {
  const clean = (text || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || fallback;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "baixador-progresso") return;
  progressoEl.hidden = false;
  if (msg.stage === "playlist") {
    barraFill.style.width = "5%";
    progressoTexto.textContent = "Abrindo a playlist do vídeo…";
  } else if (msg.stage === "baixando") {
    const pct = msg.total ? Math.round((msg.done / msg.total) * 100) : 0;
    barraFill.style.width = `${pct}%`;
    progressoTexto.textContent = `Baixando pedaço ${msg.done} de ${msg.total} (${fmtBytes(msg.bytes)})… não feche a aba do vídeo.`;
  } else if (msg.stage === "extraindo") {
    barraFill.style.width = "80%";
    progressoTexto.textContent = "Extraindo só o áudio…";
  } else if (msg.stage === "pronto") {
    barraFill.style.width = "100%";
    progressoTexto.textContent = `Pronto: ${msg.filename} (${fmtBytes(msg.bytes)}). Veja na pasta Downloads.`;
  }
});

async function inject() {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}

function esperarDownload(id) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.downloads.onChanged.removeListener(listener);
      resolve("sem-confirmacao");
    }, 10 * 60 * 1000);
    function listener(delta) {
      if (delta.id !== id || !delta.state) return;
      if (delta.state.current === "complete") {
        clearTimeout(timer);
        chrome.downloads.onChanged.removeListener(listener);
        resolve("complete");
      } else if (delta.state.current === "interrupted") {
        clearTimeout(timer);
        chrome.downloads.onChanged.removeListener(listener);
        reject(new Error("O Chrome interrompeu o download. Veja em Ctrl+J o motivo."));
      }
    }
    chrome.downloads.onChanged.addListener(listener);
  });
}

function esperarSalvar() {
  let resolver, rejeitar;
  const promise = new Promise((resolve, reject) => { resolver = resolve; rejeitar = reject; });
  const timer = setTimeout(() => {
    chrome.runtime.onMessage.removeListener(listener);
    rejeitar(new Error("Sem confirmação do download. Recarregue a página (F5) e tente de novo."));
  }, 10 * 60 * 1000);
  function listener(msg) {
    if (!msg || msg.type !== "salvar-resultado") return;
    clearTimeout(timer);
    chrome.runtime.onMessage.removeListener(listener);
    if (msg.ok) resolver(msg);
    else rejeitar(new Error(msg.error || "O download não foi concluído."));
  }
  chrome.runtime.onMessage.addListener(listener);
  promise.cancelar = () => {
    clearTimeout(timer);
    chrome.runtime.onMessage.removeListener(listener);
  };
  return promise;
}

async function executarESalvar(func, args) {
  await inject();
  // Ponte no mundo principal da página: é lá que o blob do player
  // foi criado e pode ser lido. Instalada uma vez por página.
  await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: () => {
      if (window.__baixadorBridge) return;
      window.__baixadorBridge = true;
      window.addEventListener("message", async (e) => {
        if (e.source !== window || !e.data || e.data.type !== "baixador-blob-pedido") return;
        const { id, url } = e.data;
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          const bytes = await resp.arrayBuffer();
          window.postMessage(
            { type: "baixador-blob-resposta", id, bytes, mime: resp.headers.get("content-type") || "" },
            "*",
            [bytes]
          );
        } catch (err) {
          let error = String((err && err.message) || err);
          const el = document.querySelector("video, audio");
          if (el && el.srcObject && window.MediaSource && el.srcObject instanceof MediaSource) {
            error = "Este player usa streaming sem arquivo único (tipo YouTube): não há um arquivo para baixar nesta página.";
          }
          window.postMessage({ type: "baixador-blob-resposta", id, error }, "*");
        }
      });
    },
  }).catch(() => {});
  const espera = esperarSalvar();
  try {
    // Função assíncrona na página: o retorno do executeScript vem
    // sempre null no Chrome. Quem avisa o fim é a mensagem
    // "salvar-resultado" (sucesso do fundo ou erro da página).
    await chrome.scripting.executeScript({ target: { tabId }, func, args });
  } catch (e) {
    espera.cancelar();
    throw e;
  }
  return espera;
}

async function baixar(item, btn) {
  btn.disabled = true;
  btn.textContent = "Baixando…";
  try {
    if (item.kind === "file") {
      const ext = (item.name.match(/\.(mp4|webm|mov|m4v|mp3|wav|m4a|ogg|oga|flac|aac)$/i) || [".mp4"])[0].toLowerCase();
      const id = await chrome.downloads.download({
        url: item.url,
        filename: safeName(pageTitle, "video") + ext,
        saveAs: true,
      });
      if (id === undefined) throw new Error("Download cancelado na janela de salvar.");
      await esperarDownload(id);
      btn.textContent = "Baixado ✓";
    } else if (item.kind === "blob") {
      await executarESalvar(
        (url, name) => {
          globalThis.BaixadorVideos.downloadBlob(url, name).catch((e) => {
            try {
              chrome.runtime.sendMessage({
                type: "salvar-resultado", ok: false,
                error: "A página não entregou a mídia: " + String((e && e.message) || e),
              });
            } catch (err) {}
          });
        },
        [item.url, safeName(pageTitle, "midia")]
      );
      btn.textContent = "Baixado ✓";
      progressoEl.hidden = false;
      barraFill.style.width = "100%";
      progressoTexto.textContent = "Pronto: veja o arquivo na pasta Downloads (Ctrl+J mostra o caminho).";
    } else if (item.kind === "hls") {
      const r = await executarESalvar(
        (url, name) => {
          globalThis.BaixadorVideos.downloadHls(url, name).catch((e) => {
            try {
              chrome.runtime.sendMessage({
                type: "salvar-resultado", ok: false,
                error: "Falha ao montar o vídeo: " + String((e && e.message) || e),
              });
            } catch (err) {}
          });
        },
        [item.url, safeName(pageTitle, "video")]
      );
      btn.textContent = "Baixado ✓";
      if (r && r.separateAudio) {
        progressoTexto.textContent += " Atenção: este stream tinha áudio separado, o arquivo pode sair sem som — me avise que eu ajusto.";
      }
    }
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Tentar de novo";
    progressoEl.hidden = false;
    progressoTexto.innerHTML = "";
    const span = document.createElement("span");
    span.className = "erro";
    span.textContent = `Não deu: ${e && e.message ? e.message : e}`;
    progressoTexto.appendChild(span);
  }
}

async function baixarSoAudio(item, btn) {
  btn.disabled = true;
  btn.textContent = "Extraindo áudio…";
  try {
    await executarESalvar(
      (it, name) => {
          globalThis.BaixadorVideos.downloadAudioOnly(it, name).catch((e) => {
            try {
              chrome.runtime.sendMessage({
                type: "salvar-resultado", ok: false,
                error: "Falha ao extrair o áudio: " + String((e && e.message) || e),
              });
            } catch (err) {}
          });
        },
      [{ url: item.url, kind: item.kind }, safeName(pageTitle, "audio")]
    );
    btn.textContent = "Áudio baixado ✓";
    progressoEl.hidden = false;
    barraFill.style.width = "100%";
    progressoTexto.textContent = "Pronto: o WAV do áudio está na pasta Downloads (Ctrl+J mostra o caminho).";
  } catch (e) {
    btn.disabled = false;
    btn.textContent = "Tentar de novo";
    progressoEl.hidden = false;
    progressoTexto.innerHTML = "";
    const span = document.createElement("span");
    span.className = "erro";
    span.textContent = `Não deu: ${e && e.message ? e.message : e}`;
    progressoTexto.appendChild(span);
  }
}

function render(items) {
  listaEl.innerHTML = "";
  if (!items.length) {
    statusEl.textContent = "Nenhum vídeo/áudio detectado ainda. Dê play, espere começar e abra a extensão de novo.";
    return;
  }
  const nv = items.filter((i) => i.mediaType === "video").length;
  const na = items.filter((i) => i.mediaType === "audio").length;
  statusEl.textContent = `${items.length} mídia(s) detectada(s): ${nv} vídeo(s), ${na} áudio(s)`;
  for (const item of items) {
    const li = document.createElement("li");
    const nome = document.createElement("div");
    nome.className = "nome";
    nome.textContent = item.name;
    const meta = document.createElement("div");
    meta.className = "meta";
    const tipo = { hls: "Stream HLS (junta os pedaços)", file: "Arquivo direto", dash: "Stream DASH", blob: "Mídia já carregada pelo player" }[item.kind] + (item.viaRede ? " · capturado da rede" : "");
    const res = item.width ? ` · ${item.width}×${item.height}` : "";
    const dur = item.duration ? ` · ${Math.floor(item.duration / 60)}min${String(item.duration % 60).padStart(2, "0")}s` : "";
    meta.textContent = `${tipo}${res}${dur}`;
    li.append(nome, meta);
    if (item.kind === "dash") {
      const aviso = document.createElement("div");
      aviso.className = "meta";
      aviso.textContent = "DASH ainda não é suportado nesta versão (geralmente é vídeo protegido).";
      li.appendChild(aviso);
    } else {
      const btn = document.createElement("button");
      btn.textContent = "Baixar";
      btn.addEventListener("click", () => baixar(item, btn));
      li.appendChild(btn);
      if (item.mediaType === "video") {
        const btnAudio = document.createElement("button");
        btnAudio.className = "secundario";
        btnAudio.textContent = "Baixar só o áudio";
        btnAudio.addEventListener("click", () => baixarSoAudio(item, btnAudio));
        li.appendChild(btnAudio);
      }
    }
    listaEl.appendChild(li);
  }
}

// Atualização via GitHub: o popup só CONSULTA a versão publicada;
// quem baixa o código novo é o atualizar.bat na pasta da extensão
// (git pull), e o botão Recarregar relê a pasta sem abrir
// chrome://extensions. A extensão nunca executa código baixado.
const REPO_MANIFEST = "https://raw.githubusercontent.com/gabrielsemeler/baixador-de-videos/main/manifest.json";
function cmpVersao(a, b) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
document.getElementById("verificar").addEventListener("click", async (ev) => {
  const texto = document.getElementById("atualizacao-texto");
  ev.target.disabled = true;
  texto.textContent = "Consultando o GitHub…";
  try {
    const res = await fetch(REPO_MANIFEST, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remoto = (await res.json()).version;
    const local = chrome.runtime.getManifest().version;
    texto.textContent = cmpVersao(remoto, local) > 0
      ? `Tem versão nova: ${remoto} (a sua é ${local}). Rode o atualizar.bat na pasta da extensão e depois clique em Recarregar extensão.`
      : `Você já está na versão mais nova (${local}).`;
  } catch (e) {
    texto.textContent = `Não consegui consultar o GitHub: ${e.message}`;
  } finally {
    ev.target.disabled = false;
  }
});
document.getElementById("recarregar").addEventListener("click", () => chrome.runtime.reload());

const autoEl = document.getElementById("auto");
const DETECTOR_ID = "baixador-detector";
async function refreshAuto() {
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [DETECTOR_ID] });
  autoEl.checked = registered.length > 0;
}
autoEl.addEventListener("change", async () => {
  try {
    if (autoEl.checked) {
      const granted = await chrome.permissions.request({ origins: ["<all_urls>"] });
      if (!granted) { autoEl.checked = false; return; }
      if (tabId) {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ["content.js", "detector.js"],
        }).catch(() => {});
      }
      await chrome.scripting.registerContentScripts([{
        id: DETECTOR_ID,
        js: ["content.js", "detector.js"],
        matches: ["<all_urls>"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      }]);
    } else {
      await chrome.scripting.unregisterContentScripts({ ids: [DETECTOR_ID] }).catch(() => {});
      if (!redeEl.checked) {
        await chrome.permissions.remove({ origins: ["<all_urls>"] }).catch(() => {});
      }
      if (tabId) chrome.action.setBadgeText({ tabId, text: "" });
    }
  } catch (e) {
    autoEl.checked = !autoEl.checked;
    statusEl.textContent = `Não consegui mudar a detecção automática: ${e.message}`;
  }
});
refreshAuto();

const redeEl = document.getElementById("rede");
async function refreshRede() {
  redeEl.checked = await chrome.permissions.contains({
    permissions: ["webRequest", "storage"], origins: ["<all_urls>"],
  }).catch(() => false);
}
redeEl.addEventListener("change", async () => {
  try {
    if (redeEl.checked) {
      const granted = await chrome.permissions.request({
        permissions: ["webRequest", "storage"], origins: ["<all_urls>"],
      });
      if (!granted) { redeEl.checked = false; return; }
      statusEl.textContent = "Detecção por rede ligada. Dê play no vídeo, espere começar e abra a extensão de novo.";
    } else {
      await chrome.permissions.remove({ permissions: ["webRequest", "storage"] }).catch(() => {});
      if (!autoEl.checked) {
        await chrome.permissions.remove({ origins: ["<all_urls>"] }).catch(() => {});
      }
    }
  } catch (e) {
    redeEl.checked = !redeEl.checked;
    statusEl.textContent = `Não consegui mudar a detecção por rede: ${e.message}`;
  }
});
refreshRede();

(async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) throw new Error("Nenhuma aba ativa.");
    tabId = tab.id;
    await inject();
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => globalThis.BaixadorVideos.scan(),
    });
    const data = res.result;
    pageTitle = data.pageTitle;
    let items = data.items;
    try {
      const rede = await chrome.runtime.sendMessage({ type: "listar-rede", tabId });
      if (rede && rede.items && rede.items.length) {
        const vistos = new Set(items.map((i) => i.url));
        items = items.concat(rede.items.filter((i) => !vistos.has(i.url)));
      }
    } catch (e) {}
    render(items);
    if (autoEl.checked) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["detector.js"],
      }).catch(() => {});
    }
  } catch (e) {
    statusEl.innerHTML = "";
    const span = document.createElement("span");
    span.className = "erro";
    span.textContent = `Não consegui ler esta página (${e.message}). Páginas internas do Chrome (chrome://) e a loja de extensões são bloqueadas pelo próprio Chrome.`;
    statusEl.appendChild(span);
  }
})();
