// Prévias locais no FilePicker do Foundry. O caminho do arquivo continua no <li> nativo.
const pickers = new WeakMap();

function dispose(picker) {
  pickers.get(picker)?.();
  pickers.delete(picker);
}

function player() {
  const video = document.createElement("video");
  video.muted = video.defaultMuted = video.playsInline = true;
  video.disablePictureInPicture = true;
  video.draggable = false;
  return video;
}

function release(video) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

// Uma decodificação por vez. Fora da prévia animada, guardar apenas uma imagem pequena.
function thumbnail(row, done) {
  const video = player();
  const timeout = setTimeout(stop, 8000);
  function stop() {
    clearTimeout(timeout);
    video.onerror = video.onloadedmetadata = video.onloadeddata = video.onseeked = null;
    release(video);
    done();
  }
  function capture() {
    if (video.seeking || video.readyState < 2) return;
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = row.querySelector("img[data-webm-poster]");
      img.src = canvas.toDataURL("image/webp", 0.9);
      img.style.display = "block";
      row.querySelector("i.fa-file-video")?.style.setProperty("display", "none");
      if (row.parentElement?.classList.contains("tiles")) {
        const badge = document.createElement("span");
        badge.className = "fa-solid fa-play";
        badge.setAttribute("aria-hidden", "true");
        badge.style.cssText = "position:absolute;bottom:5px;right:5px;pointer-events:none;color:#f5ebdc;background:#15121cdd;font-size:9px;border-radius:50%;display:grid;place-items:center;width:18px;height:18px;padding-left:1px";
        row.style.position = "relative";
        row.append(badge);
      }
    } catch {
      // Um vídeo inválido ou sem permissão de leitura mantém o ícone do Foundry.
    } finally {
      stop();
    }
  }
  video.onerror = stop;
  video.onloadedmetadata = () => {
    if (Number.isFinite(video.duration) && video.duration > 0.1) video.currentTime = video.duration * 0.25;
  };
  video.onloadeddata = video.onseeked = capture;
  video.src = row.dataset.path;
  return stop;
}

function show(row, root) {
  const box = document.createElement("aside");
  box.className = "tagmar-webm-preview";
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;pointer-events:none;z-index:100000;margin:0;padding:5px;background:#0b0a10;color:#eee6da;border:1px solid #675648;border-radius:6px;box-shadow:0 5px 18px #0009;box-sizing:border-box;overflow:hidden";
  const rect = row.getBoundingClientRect(), frame = root.getBoundingClientRect();
  const width = Math.min(246, innerWidth - 16, innerHeight - 54);
  if (width < 60) return;
  const left = frame.right + width + 18 <= innerWidth ? frame.right + 10 :
    frame.left >= width + 18 ? frame.left - width - 10 :
    rect.left + rect.width / 2 < innerWidth / 2 ? innerWidth - width - 8 : 8;
  let top = rect.top + (rect.height - width - 28) / 2;
  if (left < rect.right && left + width > rect.left) {
    top = rect.top >= width + 38 ? rect.top - width - 38 : rect.bottom + 8;
  }
  Object.assign(box.style, {width:width+"px", left:left+"px",
    top:Math.max(8, Math.min(top, innerHeight - width - 40))+"px"});
  const caption = document.createElement("div");
  caption.textContent = row.dataset.name;
  caption.style.cssText = "text-align:center;font:13px/24px var(--font-primary,sans-serif);white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
  const still = row.querySelector("img[data-webm-poster]");
  const animate = !game.settings.get("core", "photosensitiveMode") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!animate && !still?.src) return;
  const media = animate ? player() : still.cloneNode();
  media.style.cssText = "display:block;width:100%;aspect-ratio:1;object-fit:contain;background:#000;border:0;border-radius:3px";
  box.append(media, caption);
  document.body.append(box);
  if (animate) {
    media.loop = true;
    if (still?.src) media.poster = still.src;
    media.src = row.dataset.path;
    media.play().catch(() => { if (!media.poster) box.remove(); });
  }
  return () => {
    box.remove();
    if (animate) release(media);
  };
}

Hooks.on("closeFilePicker", dispose);
Hooks.on("renderFilePicker", (picker, html) => {
  const root = html?.nodeType ? html : html?.[0];
  const list = root?.querySelector?.("ul.files-list");
  if (list?.dataset.tagmarWebm) return;
  dispose(picker);
  if (!list) return;
  const rows = [...list.querySelectorAll("li.file[data-path]")].filter(row => {
    if (!/\.webm(?:[?#]|$)/i.test(row.dataset.path)) return false;
    try { return new URL(row.dataset.path, document.baseURI).origin === location.origin; }
    catch { return false; }
  });
  if (!rows.length) return;
  list.dataset.tagmarWebm = "true";
  const controller = new AbortController(), options = {signal:controller.signal};
  const queue = new Set();
  let cancel, timer, close, disposed = false;
  function hide() {
    clearTimeout(timer);
    close?.();
    close = null;
  }
  function pump() {
    if (disposed || cancel || !queue.size) return;
    const row = queue.values().next().value;
    queue.delete(row);
    observer.unobserve(row);
    cancel = thumbnail(row, () => { cancel = null; pump(); });
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) queue.add(entry.target);
      else queue.delete(entry.target);
    }
    pump();
  });
  for (const row of rows) {
    // O arraste nativo do FilePicker procura uma imagem mesmo em vídeos.
    if (!row.querySelector("img")) {
      const img = document.createElement("img");
      img.dataset.webmPoster = "";
      img.alt = row.dataset.name;
      img.draggable = false;
      img.style.cssText = "display:none;pointer-events:none;background:#07070a;object-fit:contain";
      if (list.classList.contains("thumbs")) img.width = img.height = 48;
      row.prepend(img);
      if (!list.classList.contains("details")) observer.observe(row);
    }
    row.addEventListener("pointerenter", event => {
      hide();
      if (event.pointerType === "touch" || event.buttons) return;
      timer = setTimeout(() => { if (row.isConnected) close = show(row, root); }, 180);
    }, options);
    row.addEventListener("pointerleave", hide, options);
  }
  root.addEventListener("dragstart", hide, options);
  root.addEventListener("input", hide, options);
  root.addEventListener("scroll", hide, {...options, capture:true});
  window.addEventListener("resize", hide, options);
  window.addEventListener("blur", hide, options);
  pickers.set(picker, () => {
    disposed = true;
    controller.abort();
    observer.disconnect();
    queue.clear();
    cancel?.();
    hide();
  });
});
