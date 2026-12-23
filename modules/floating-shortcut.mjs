const setting = "mapFloatingShortcut";
const id = "tagmar-floating-shortcut";

export function registerFloatingShortcut() {
  let remove;
  function render() {
    remove?.();
    remove = undefined;
    const choice = game.settings.get(game.system.id, setting);
    const treasure = choice === "treasure";
    if (choice === "off" || (treasure && !game.tagmar?.tesouroGrupo)) return;
    if (!treasure && !game.settings.get(game.system.id, "mapSidebarShortcuts")) return;
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    const title = treasure ? "Tesouro do Grupo" : "Menu do Tagmar";
    button.title = title + " · Arraste para mover. Clique com o botão direito para voltar ao canto.";
    button.setAttribute("aria-label", title);
    button.innerHTML = '<i class="fa-solid fa-grip-vertical" aria-hidden="true"></i>' +
      (treasure ? '<i class="fa-solid fa-box-open" aria-hidden="true"></i>' : '<b aria-hidden="true">T</b>') +
      '<span>' + title + '</span>';
    (document.getElementById("interface") ?? document.body).append(button);
    remove = movable(button);
    button.addEventListener("click", () => {
      if (treasure) return game.tagmar.tesouroGrupo.open();
      const menu = document.querySelector('#scene-controls [data-control="tagmar"]');
      if (menu) menu.click();
      else ui.notifications.info("Ative a opção de agrupar ferramentas do Tagmar nas configurações do mapa.");
    });
  }
  Hooks.once("init", () => game.settings.register(game.system.id, setting, {
    name: "Mapa — atalho flutuante",
    hint: "Arraste para mover. O botão direito restaura a posição. Para abrir o menu, ative também o agrupamento das ferramentas.",
    scope: "user", type: String, config: true, default: "treasure",
    choices: {treasure: "Tesouro do Grupo", menu: "Menu do Tagmar", off: "Oculto"},
    onChange: render
  }));
  Hooks.once("ready", () => {
    const style = document.createElement("style");
    style.textContent = `
      #tagmar-floating-shortcut {
        position:fixed; z-index:calc(var(--z-index-app,30) + 1); pointer-events:auto;
        display:inline-flex; align-items:center; justify-content:center; gap:9px;
        width:max-content; max-width:100vw; height:40px; padding:0 15px 0 10px;
        color:#f9e7c6; background:linear-gradient(#24202a,#110f17); border:1px solid #aa782d;
        border-radius:7px; box-shadow:0 2px 7px #0009; font:600 15px "Signika",sans-serif;
        white-space:nowrap; touch-action:none; user-select:none; cursor:pointer;
        transition:background-color .12s, border-color .12s, box-shadow .12s;
      }
      #tagmar-floating-shortcut > * {pointer-events:none; margin:0}
      #tagmar-floating-shortcut i, #tagmar-floating-shortcut b {color:#ffd16d}
      #tagmar-floating-shortcut b {font:bold 21px Georgia,serif}
      #tagmar-floating-shortcut .fa-grip-vertical {font-size:13px; color:#b4a18a}
      #tagmar-floating-shortcut:is(:hover,:focus-visible,.is-moving) {
        border-color:#ffd16d; box-shadow:0 0 8px #d98a3266; background:#302535;
      }
      #tagmar-floating-shortcut.is-moving {cursor:grabbing}
    `;
    document.head.append(style);
    render();
  });
  return render;
}

// Cada usuário mantém a posição do seu atalho neste navegador e neste mundo.
function movable(button) {
  const key = [game.system.id, game.world.id, game.user.id, button.id].join(".");
  let saved = null, drag = null, ignoreClick = false;
  try {
    const pos = JSON.parse(localStorage.getItem(key));
    if (Number.isFinite(pos?.x) && Number.isFinite(pos?.y)) saved = pos;
  } catch { /* Armazenamento local indisponível. */ }

  function place(pos = saved) {
    const {width, height} = button.getBoundingClientRect();
    const edge = document.querySelector("#sidebar-tabs")?.getBoundingClientRect().left;
    const right = edge > width + 32 ? edge : innerWidth;
    const x = pos?.x ?? right - width - 24;
    const y = pos?.y ?? 36;
    button.style.left = Math.floor(Math.max(0, Math.min(x, innerWidth - width))) + "px";
    button.style.top = Math.floor(Math.max(0, Math.min(y, innerHeight - height))) + "px";
  }
  function save(pos) {
    saved = pos;
    try {
      if (pos) localStorage.setItem(key, JSON.stringify(pos));
      else localStorage.removeItem(key);
    } catch { /* A posição continua válida durante esta sessão. */ }
    place();
  }
  button.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    e.stopPropagation();
    ignoreClick = false;
    const {left, top} = button.getBoundingClientRect();
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, left, top};
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!ignoreClick && Math.hypot(dx, dy) < 5) return;
    ignoreClick = true;
    button.classList.add("is-moving");
    place({x:drag.left + dx, y:drag.top + dy});
  });
  function finish(e) {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    button.classList.remove("is-moving");
    if (e.type === "pointerup" && ignoreClick) {
      const {left:x, top:y} = button.getBoundingClientRect();
      save({x, y});
    } else place();
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(event, finish);
  button.addEventListener("click", e => {
    e.stopPropagation();
    if (ignoreClick && e.detail) e.stopImmediatePropagation();
    ignoreClick = false;
  });
  button.addEventListener("contextmenu", e => {
    e.preventDefault();
    e.stopPropagation();
    save(null);
  });
  const fit = () => { if (!drag) place(); };
  const observer = new ResizeObserver(fit);
  observer.observe(button);
  const sidebar = document.querySelector("#ui-right");
  if (sidebar) observer.observe(sidebar);
  window.addEventListener("resize", fit);
  place();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", fit);
    button.remove();
  };
}
