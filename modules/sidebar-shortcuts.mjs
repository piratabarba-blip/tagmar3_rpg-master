import {registerFloatingShortcut} from "./floating-shortcut.mjs";

// A coluna do Tagmar usa os controles do Foundry e as ações dos próprios módulos.
const GROUP = "tagmar";
const SETTING = "mapSidebarShortcuts";
const GENERATOR = "tagmar-personagens";
export const SHORTCUTS = Object.freeze([
  "tagmarCentralizar", "tagmarRolagem", "tagmarTabelaAcoes", "tagmarTabelaResistencia",
  "tagmar-calendario", "tagmarVotacao", "tesourosTagmar",
  "tagmar-viagens", GENERATOR, "tagmar-tesouro"
]);

function generatorTool() {
  if (!game.user.isGM || !game.modules.get(GENERATOR)?.active) return null;
  return {
    name: GENERATOR, title: "Tagmar — Gerar personagens, PNJs e criaturas",
    icon: "fa-solid fa-user-plus", button: true,
    onChange: () => {
      if (!game.user.isGM) return;
      const open = game.modules.get(GENERATOR)?.api?.open;
      if (open) return open();
      ui.controls.element.querySelector("[data-tg-generator-row] button")?.click();
    }
  };
}

export function groupTagmarTools(controls) {
  if (!game.settings.get(game.system.id, SETTING) || controls[GROUP]) return;
  const tokens = controls.tokens ?? controls.token;
  const tools = {};
  for (const id of SHORTCUTS) {
    const travel = id === "tagmar-viagens";
    const parent = travel ? controls[id] : tokens;
    if (parent?.visible === false) continue;
    const original = id === GENERATOR ? generatorTool() : parent?.tools?.[travel ? "planner" : id];
    if (!original?.button || original.toggle || original.visible === false || typeof original.onChange !== "function") continue;
    tools[id] = {
      ...original, name: id, order: Object.keys(tools).length,
      title: travel ? parent.title : original.title
    };
    if (travel) delete controls[id];
    else if (id !== GENERATOR) delete tokens.tools[id];
  }
  if (!Object.keys(tools).length) return;
  // Sem onChange de camada. As ações abrem janelas e não devem soltar os tokens.
  controls[GROUP] = {
    name: GROUP, title: "Tagmar", icon: "tagmar-tools-icon", tools,
    order: 1 + Math.max(0, ...Object.values(controls).map(c => Number(c.order) || 0))
  };
}

function styleGroup() {
  if (document.getElementById("tagmar-sidebar-shortcuts-style")) return;
  const style = document.createElement("style");
  style.id = "tagmar-sidebar-shortcuts-style";
  const xxx = game.system.id === "tagmar_rpg";
  const logo = xxx ? new URL("../assets/logodice.png", import.meta.url).href : null;
  style.textContent = `
    #scene-controls button.tagmar-tools-icon {position:relative;padding:0;}
    #scene-controls button.tagmar-tools-icon::before {
      position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;content:"T";font: bold 1.35rem Georgia,serif;color:#ffd577;
      text-shadow:0 1px 2px #120900;
    }
    ${logo ? `#scene-controls button.tagmar-tools-icon::before {
      content:"";width:auto;height:auto;display:block;
      background:url("${logo}") center 58% / 174% auto no-repeat;
      filter:drop-shadow(0 1px 1px #230f00);
    }` : ""}
    #scene-controls:has([data-control="tagmar"]) [data-tg-generator-row] {display:none !important}
  `;
  document.head.append(style);
}

if (globalThis.Hooks) {
  const updateShortcut = registerFloatingShortcut();
  Hooks.once("init", () => game.settings.register(game.system.id, SETTING, {
    name: "Mapa — agrupar ferramentas do Tagmar",
    hint: "Reúne os atalhos no botão T da barra lateral. Desmarque para usar os controles originais.",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => {
      ui.controls?.render({force:true, reset:true, control:"tokens"});
      updateShortcut();
    }
  }));
  // Registrar após o init permite incluir tesouros e os atalhos dos módulos ativos.
  Hooks.once("setup", () => {
    styleGroup();
    Hooks.on("getSceneControlButtons", groupTagmarTools);
  });
}

