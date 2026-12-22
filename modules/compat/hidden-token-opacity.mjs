// Só a visualização local do mestre. O documento e a visibilidade continuam a cargo do Foundry.
const opacitySetting = "hiddenTokenOpacity";
const outlineSetting = "hiddenTokenOutline";
const outlines = new WeakMap();
let outlineFilter;

function refreshHiddenTokens() {
  if (!game.user?.isGM) return;
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) {
    if (token.document.hidden) token.renderFlags.set({refreshState: true});
  }
}

Hooks.once("init", () => {
  game.settings.register(game.system.id, outlineSetting, {
    name: "Mapa — contorno vermelho dos tokens ocultos",
    hint: "Destaca a silhueta dos tokens ocultos apenas para o mestre neste dispositivo, mesmo sem selecioná-los.",
    scope: "client",
    get config() { return Boolean(game.user?.isGM); },
    type: Boolean, default: true, onChange: refreshHiddenTokens
  });
  game.settings.register(game.system.id, opacitySetting, {
    name: "Mapa — opacidade dos tokens ocultos (%)",
    hint: "Somente na visão do mestre, neste dispositivo. Valores maiores deixam os tokens ocultos mais visíveis. O padrão do Tagmar é 90% e o do Foundry é 50%. Preserva transparências menores configuradas no token.",
    scope: "client",
    get config() { return Boolean(game.user?.isGM); },
    type: Number, default: 90, range: {min: 0, max: 100, step: 5},
    onChange: refreshHiddenTokens
  });
});

// O filtro nativo multiplica a espessura pelo zoom. Manter o traço em pixels de tela.
function updateThickness() {
  if (!outlineFilter) return;
  outlineFilter.thickness = 2.5 / Math.max(0.05, canvas.stage.scale.x);
  outlineFilter.padding = 5;
}

function removeOutline(token) {
  const sprite = outlines.get(token);
  if (!sprite) return;
  outlines.delete(token);
  // A textura (inclusive WebM) pertence ao token.
  if (!sprite.destroyed) sprite.destroy({texture: false, baseTexture: false});
}

function syncOutline(token, mesh) {
  if (!mesh.texture || !mesh.visible || !mesh.alpha || !game.settings.get(game.system.id, outlineSetting)) {
    return removeOutline(token);
  }
  let sprite = outlines.get(token);
  if (!sprite || sprite.destroyed || sprite.parent !== token) {
    removeOutline(token);
    if (!outlineFilter) {
      const Filter = globalThis.foundry?.canvas?.rendering?.filters?.OutlineOverlayFilter;
      if (!Filter) return;
      outlineFilter = Filter.create({outlineColor: [1, 0.075, 0.04, 1], knockout: true, wave: false, alphaThreshold: 0.35});
      outlineFilter.animated = false;
      outlineFilter.autoFit = true;
      updateThickness();
    }
    // Desenhar somente o contorno, acima da iluminação do mapa e atrás dos controles.
    sprite = new PIXI.Sprite(mesh.texture);
    sprite.eventMode = "none";
    sprite.zIndex = -2;
    sprite.filters = [outlineFilter];
    token.addChildAt(sprite, 0);
    outlines.set(token, sprite);
  }
  if (sprite.texture !== mesh.texture) sprite.texture = mesh.texture;
  sprite.anchor.copyFrom(mesh.anchor);
  sprite.scale.copyFrom(mesh.scale);
  sprite.rotation = mesh.rotation;
  sprite.position.set(mesh.position.x - token.position.x, mesh.position.y - token.position.y);
}

Hooks.on("canvasPan", updateThickness);
Hooks.on("destroyToken", removeOutline);
Hooks.on("canvasTearDown", () => { outlineFilter = undefined; });

Hooks.on("refreshToken", (token, flags) => {
  const {document: doc, mesh} = token;
  if (!game.user?.isGM || !doc.hidden || !mesh || mesh.destroyed || !doc.alpha) return removeOutline(token);
  const sourceAlpha = doc._source?.alpha;
  // Substituir só o limite nativo de 50%. Preservar efeitos e a transparência do arraste.
  if ((flags?.refreshState || flags?.refreshMesh) && Number.isFinite(sourceAlpha)
      && doc.alpha === Math.min(sourceAlpha, 0.5) && mesh.alpha === token.alpha * doc.alpha) {
    const limit = game.settings.get(game.system.id, opacitySetting) / 100;
    mesh.alpha = token.alpha * Math.min(sourceAlpha, limit);
  }
  syncOutline(token, mesh);
});
