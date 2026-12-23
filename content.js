// Baixador de Vídeos (nosso) — código injetado na página somente quando
// você clica no ícone da extensão (permissão activeTab).
//
// O que este arquivo faz:
//   1. scan()        — lista vídeos que a página já carregou.
//   2. downloadHls() — baixa um stream HLS (.m3u8) sem DRM, juntando os
//                      pedaços num arquivo só, dentro do seu navegador.
//   3. downloadAudioOnly() — baixa a mídia e salva só a trilha de áudio
//                      como WAV, extraída dentro do seu navegador.
//
// O que ele NUNCA faz:
//   - não envia nada para servidor nenhum (só busca o próprio vídeo);
//   - não lê cookie, senha, formulário nem texto da página;
//   - não quebra DRM nem vídeo criptografado (para e avisa);
//   - não roda sozinho: só quando você clica em "Baixar".
"use strict";

(function () {
  const VIDEO_EXT = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;
  const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|oga|flac|aac)(\?|#|$)/i;
  const HLS_EXT = /\.m3u8(\?|#|$)/i;
  const DASH_EXT = /\.mpd(\?|#|$)/i;

  function kindOf(url) {
    if (HLS_EXT.test(url)) return "hls";
    if (DASH_EXT.test(url)) return "dash";
    if (VIDEO_EXT.test(url) || AUDIO_EXT.test(url)) return "file";
    return null;
  }

  function mediaTypeOf(url, extra) {
    if (extra && extra.mediaType) return extra.mediaType;
    if (AUDIO_EXT.test(url)) return "audio";
    if (VIDEO_EXT.test(url) || HLS_EXT.test(url) || DASH_EXT.test(url)) return "video";
    return "midia";
  }

  function fileNameFrom(url, fallback) {
    try {
      const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
      return name || fallback;
    } catch {
      return fallback;
    }
  }

  // ---------- detecção ----------
  function scan() {
    const found = new Map();
    const add = (url, extra) => {
      if (!url || typeof url !== "string") return;
      if (url.startsWith("data:")) return;
      if (url.startsWith("blob:")) {
        if (!found.has(url)) found.set(url, Object.assign({ url, kind: "blob", name: "midia-da-pagina", mediaType: mediaTypeOf(url, extra) }, extra || {}));
        return;
      }
      let abs;
      try {
        abs = new URL(url, location.href).href;
      } catch {
        return;
      }
      const kind = kindOf(abs);
      if (!kind) return;
      const prev = found.get(abs) || {};
      found.set(abs, Object.assign({ url: abs, kind, name: fileNameFrom(abs, "video"), mediaType: mediaTypeOf(abs, extra) }, prev, extra || {}));
    };

    // 1) elementos <video>/<audio> e <source> da página
    document.querySelectorAll("video, audio").forEach((v) => {
      const info = { mediaType: v.tagName === "AUDIO" ? "audio" : "video" };
      if (v.videoWidth) info.width = v.videoWidth;
      if (v.videoHeight) info.height = v.videoHeight;
      if (Number.isFinite(v.duration) && v.duration > 0) info.duration = Math.round(v.duration);
      add(v.currentSrc || v.src, info);
      v.querySelectorAll("source").forEach((s) => add(s.src, info));
    });

    // 2) meta tags de compartilhamento (og:video)
    document
      .querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[property="og:audio"], meta[property="og:audio:url"], meta[property="og:audio:secure_url"]')
      .forEach((m) => add(m.content));

    // 3) links diretos para arquivo de vídeo
    document.querySelectorAll("a[href]").forEach((a) => add(a.href));

    // 4) o que o player já baixou nesta página (pega o .m3u8 do HLS,
    //    que normalmente não aparece no HTML)
    try {
      performance.getEntriesByType("resource").forEach((r) => add(r.name));
    } catch {
      /* performance indisponível: segue com o resto */
    }

    const order = { hls: 0, file: 1, blob: 2, dash: 3 };
    return {
      pageTitle: document.title || "",
      pageUrl: location.href,
      items: [...found.values()].sort((a, b) => order[a.kind] - order[b.kind]),
    };
  }

  // ---------- HLS: leitura da playlist ----------
  function parseAttrs(line) {
    const attrs = {};
    const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
    let m;
    while ((m = re.exec(line))) attrs[m[1]] = m[2].replace(/^"|"$/g, "");
    return attrs;
  }

  // Devolve { variants:[{url,bandwidth,resolution,audioGroup}],
  //           audioGroups:Set, segments:[{url,byteRange}], init, encrypted }
  function parsePlaylist(text, baseUrl) {
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    const variants = [];
    const segments = [];
    const audioGroups = new Set();
    let init = null;
    let encrypted = false;
    let pendingVariant = null;
    let pendingByteRange = null;
    let lastByteEnd = 0;

    for (const line of lines) {
      if (!line) continue;
      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        const a = parseAttrs(line);
        pendingVariant = {
          bandwidth: parseInt(a.BANDWIDTH || "0", 10) || 0,
          resolution: a.RESOLUTION || "",
          audioGroup: a.AUDIO || "",
        };
      } else if (line.startsWith("#EXT-X-MEDIA:")) {
        const a = parseAttrs(line);
        if (a.TYPE === "AUDIO" && a["GROUP-ID"]) audioGroups.add(a["GROUP-ID"]);
      } else if (line.startsWith("#EXT-X-KEY:")) {
        const a = parseAttrs(line);
        if (a.METHOD && a.METHOD !== "NONE") encrypted = true;
      } else if (line.startsWith("#EXT-X-MAP:")) {
        const a = parseAttrs(line);
        if (a.URI) {
          init = { url: new URL(a.URI, baseUrl).href };
          if (a.BYTERANGE) {
            const [len, off] = a.BYTERANGE.split("@").map(Number);
            init.byteRange = { start: off || 0, end: (off || 0) + len - 1 };
          }
        }
      } else if (line.startsWith("#EXT-X-BYTERANGE:")) {
        const [len, off] = line.slice("#EXT-X-BYTERANGE:".length).split("@").map(Number);
        const start = Number.isFinite(off) ? off : lastByteEnd;
        pendingByteRange = { start, end: start + len - 1 };
        lastByteEnd = start + len;
      } else if (line.startsWith("#")) {
        continue;
      } else {
        const url = new URL(line, baseUrl).href;
        if (pendingVariant) {
          variants.push(Object.assign({ url }, pendingVariant));
          pendingVariant = null;
        } else {
          const seg = { url };
          if (pendingByteRange) {
            seg.byteRange = pendingByteRange;
            pendingByteRange = null;
          }
          segments.push(seg);
        }
      }
    }
    return { variants, segments, audioGroups, init, encrypted };
  }

  function report(progress) {
    try {
      chrome.runtime.sendMessage(Object.assign({ type: "baixador-progresso" }, progress));
    } catch {
      /* popup fechado: o download continua mesmo assim */
    }
  }

  async function fetchBytes(url, byteRange) {
    const headers = {};
    if (byteRange) headers.Range = `bytes=${byteRange.start}-${byteRange.end}`;
    const res = await fetch(url, { credentials: "include", headers });
    if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status} ao buscar ${fileNameFrom(url, "pedaço")}`);
    return res.arrayBuffer();
  }

  // Baixa o HLS inteiro e salva como um arquivo só (.ts ou .mp4 conforme
  // os pedaços). Roda no contexto da página: usa a mesma sessão/origem
  // que o player usou, sem precisar de permissão para todos os sites.
  async function fetchHlsBlob(playlistUrl) {
    report({ stage: "playlist", done: 0, total: 0 });
    const masterRes = await fetch(playlistUrl, { credentials: "include" });
    if (!masterRes.ok) throw new Error(`Não consegui abrir a playlist (HTTP ${masterRes.status}).`);
    let parsed = parsePlaylist(await masterRes.text(), playlistUrl);
    let separateAudio = false;
    let resolution = "";

    if (parsed.variants.length) {
      // playlist principal: escolhe a maior qualidade
      const best = parsed.variants.slice().sort((a, b) => b.bandwidth - a.bandwidth)[0];
      resolution = best.resolution;
      separateAudio = Boolean(best.audioGroup && parsed.audioGroups.has(best.audioGroup));
      const res = await fetch(best.url, { credentials: "include" });
      if (!res.ok) throw new Error(`Não consegui abrir a playlist de qualidade (HTTP ${res.status}).`);
      parsed = parsePlaylist(await res.text(), best.url);
    }

    if (parsed.encrypted) {
      throw new Error("Este vídeo é criptografado/protegido (DRM ou chave). A extensão não quebra proteção — use o download oficial da plataforma, se houver.");
    }
    if (!parsed.segments.length) throw new Error("A playlist não tinha pedaços de vídeo para baixar.");

    const parts = [];
    let bytes = 0;
    const queue = [];
    if (parsed.init) queue.push(parsed.init);
    queue.push(...parsed.segments);

    for (let i = 0; i < queue.length; i++) {
      const buf = await fetchBytes(queue[i].url, queue[i].byteRange);
      parts.push(buf);
      bytes += buf.byteLength;
      report({ stage: "baixando", done: i + 1, total: queue.length, bytes });
    }

    const firstName = fileNameFrom(parsed.segments[0].url, "");
    const isMp4 = Boolean(parsed.init) || /\.(m4s|mp4)(\?|#|$)/i.test(firstName);
    const isAac = /\.aac(\?|#|$)/i.test(firstName);
    const ext = isMp4 ? "mp4" : isAac ? "aac" : "ts";
    const blob = new Blob(parts, { type: isMp4 ? "video/mp4" : isAac ? "audio/aac" : "video/mp2t" });
    return { blob, ext, bytes, segments: parsed.segments.length, resolution, separateAudio };
  }


  // Mídia blob: criada pela página pode não ser buscável do mundo
  // isolado da extensão ("Failed to fetch", print do Gabriel 21:16).
  // Ponte: pede os bytes ao mundo principal da página, que criou o
  // blob, e recebe por postMessage. Se for MediaSource (streaming
  // sem arquivo único), a página avisa e o erro explica.
  const pedidosBlob = new Map();
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("message", (e) => {
      if (e.source !== window || !e.data || e.data.type !== "baixador-blob-resposta") return;
      const pedido = pedidosBlob.get(e.data.id);
      if (!pedido) return;
      pedidosBlob.delete(e.data.id);
      if (e.data.error) pedido.reject(new Error(e.data.error));
      else pedido.resolve({ bytes: e.data.bytes, type: e.data.mime || "" });
    });
  }

  async function fetchMediaBytes(url) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      return { bytes: await resp.arrayBuffer(), type: resp.headers.get("content-type") || "" };
    } catch (directError) {
      if (!url.startsWith("blob:")) throw directError;
      const id = "b" + Math.random().toString(36).slice(2);
      const resposta = new Promise((resolve, reject) => {
        pedidosBlob.set(id, { resolve, reject });
        setTimeout(() => {
          if (pedidosBlob.delete(id)) {
            reject(new Error("A página não respondeu ao pedido da mídia. Recarregue a página (F5) e tente de novo."));
          }
        }, 60000);
      });
      window.postMessage({ type: "baixador-blob-pedido", id, url }, "*");
      return resposta;
    }
  }

  function prepareBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    // Mantém a URL viva tempo suficiente para baixar e escolher onde salvar.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10 * 60 * 1000);
    try {
      chrome.runtime.sendMessage({ type: "salvar-download", objectUrl, filename });
    } catch (e) { /* popup avisa se nada chegar */ }
    return { ok: true, filename, bytes: blob.size };
  }

  async function downloadHls(playlistUrl, suggestedName) {
    const r = await fetchHlsBlob(playlistUrl);
    const base = (suggestedName || "video").replace(/\.(m3u8|mp4|webm|mov|ts)$/i, "");
    const filename = `${base}.${r.ext}`;
    report({ stage: "pronto", done: r.segments, total: r.segments, bytes: r.bytes, filename });
    return Object.assign(prepareBlob(r.blob, filename), {
      segments: r.segments, resolution: r.resolution, separateAudio: r.separateAudio,
    });
  }

  // ---------- só o áudio ----------
  // Codifica um AudioBuffer como WAV 16 bits (função pura, testável).
  function encodeWav(buffer) {
    const channels = Math.min(2, buffer.numberOfChannels);
    const rate = buffer.sampleRate;
    const frames = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = channels * bytesPerSample;
    const dataSize = frames * blockAlign;
    const out = new ArrayBuffer(44 + dataSize);
    const view = new DataView(out);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); writeStr(8, "WAVE");
    writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, channels, true); view.setUint32(24, rate, true);
    view.setUint32(28, rate * blockAlign, true); view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true); writeStr(36, "data"); view.setUint32(40, dataSize, true);
    const data = [];
    for (let ch = 0; ch < channels; ch++) data.push(buffer.getChannelData(ch));
    let off = 44;
    for (let i = 0; i < frames; i++) {
      for (let ch = 0; ch < channels; ch++) {
        const sample = Math.max(-1, Math.min(1, data[ch][i]));
        view.setInt16(off, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        off += 2;
      }
    }
    return new Blob([out], { type: "audio/wav" });
  }

  async function fetchMediaBlob(item) {
    if (item.kind === "hls") return (await fetchHlsBlob(item.url)).blob;
    const { bytes, type } = await fetchMediaBytes(item.url);
    return new Blob([bytes], { type });
  }

  // Baixa a mídia e salva só a trilha de áudio como WAV. A extração é
  // feita pelo decodificador do próprio Chrome, sem servidor e sem
  // biblioteca externa. Vídeo muito longo gera WAV grande e usa memória.
  async function downloadAudioOnly(item, suggestedName) {
    report({ stage: "baixando", done: 0, total: 1, bytes: 0 });
    const blob = await fetchMediaBlob(item);
    if (!blob.size) throw new Error("Arquivo vazio: provavelmente é stream protegido (MediaSource/DRM), que a extensão não quebra.");
    report({ stage: "extraindo", done: 1, total: 1, bytes: blob.size });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    } catch {
      throw new Error("O Chrome não conseguiu decodificar o áudio desta mídia (formato não suportado ou protegido). Baixe a mídia completa e me avise.");
    } finally {
      ctx.close().catch(() => {});
    }
    const wav = encodeWav(decoded);
    const filename = `${(suggestedName || "audio").replace(/\.[a-z0-9]+$/i, "")}.wav`;
    report({ stage: "pronto", done: 1, total: 1, bytes: wav.size, filename });
    return Object.assign(prepareBlob(wav, filename), { duration: Math.round(decoded.duration) });
  }

  const EXT_BY_TYPE = {
    "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
    "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/flac": "flac",
    "audio/aac": "aac", "video/mp4": "mp4", "video/webm": "webm",
  };

  async function downloadBlob(blobUrl, suggestedName) {
    report({ stage: "baixando", done: 0, total: 1, bytes: 0 });
    const { bytes, type } = await fetchMediaBytes(blobUrl);
    const blob = new Blob([bytes], { type });
    if (!blob.size) throw new Error("Arquivo vazio: provavelmente é stream protegido (MediaSource/DRM), que a extensão não quebra.");
    const ext = EXT_BY_TYPE[(blob.type || "").split(";")[0]] || "mp3";
    const filename = `${suggestedName || "midia"}.${ext}`;
    report({ stage: "pronto", done: 1, total: 1, bytes: blob.size, filename });
    return Object.assign(prepareBlob(blob, filename), { type: blob.type });
  }

  globalThis.BaixadorVideos = { scan, downloadHls, downloadBlob, downloadAudioOnly, encodeWav, parsePlaylist, kindOf };
})();
