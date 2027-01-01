// Ficha de jogo para telas de toque. O formulário normal continua sendo do Foundry.
const modeKey = "mobileSheetMode";
const views = {
  basico: ["Ficha", "user"], combate: ["Combate", "shield-halved"],
  habilidades: ["Habilidades", "dice-d20"], magia: ["Magias", "wand-sparkles"],
  pertences: ["Pertences", "bag-shopping"], efeitos: ["Efeitos", "hourglass-half"]
};
const groups = {
  combate: {Combate:"Ataques", Tecnica_Combate:"Técnicas de combate", Defesa:"Proteções"},
  habilidades: {Habilidade:"Habilidades"}, magia: {Magia:"Magias"},
  pertences: {Pertence:"Pertences", Transporte:"Transportes", Combate:"Armas", Defesa:"Proteções"}
};
const attributes = {INT:"Intelecto", AUR:"Aura", CAR:"Carisma", FOR:"Força", FIS:"Físico", AGI:"Agilidade", PER:"Percepção"};
const resources = {ef:"EF",eh:"EH",absorcao:"Absorção",karma:"Karma",focus:"Foco"};
const money = {mo:"Ouro",mp:"Prata",mc:"Cobre"};
const modes = {auto:"Automático",desktop:"Computador",mobile:"Mobile"};
const states = new WeakMap();
const owned = a => a?.type === "Personagem" && a.isOwner && !a.pack && !a.compendium;
const normalize = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
function node(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = String(text);
  return e;
}
function icon(name) {
  const i = node("i","fa-solid fa-"+name);
  i.setAttribute("aria-hidden","true");
  return i;
}
function button(label, action, symbol, cls="") {
  const b=node("button",cls);
  b.type="button";
  b.setAttribute("aria-label",label);
  if (symbol) b.append(icon(symbol));
  if (!cls.includes("tm-icon")) b.append(node("span","",label));
  else b.title=label;
  b.addEventListener("click",async event=>{
    event.preventDefault();
    event.stopPropagation();
    if (b.disabled) return;
    b.disabled=true;
    try {await action();}
    catch(error){console.error("Tagmar Mobile",error);ui.notifications.error(error.message || "Ação indisponível.");}
    finally {b.disabled=false;}
  });
  return b;
}
function pair(parent,name,value) {
  const cell=node("div","tm-stat");
  cell.append(node("span","",name),node("strong","",value??"—"));
  parent.append(cell);
}
function numeric(label,value) {
  const field=node("label","",label);
  const input=node("input");
  input.type="number";input.step="1";input.value=String(value??0);input.required=true;
  field.append(input);
  return {field,input};
}
function popup(title){
  const d=node("dialog","tm-dialog");
  const top=node("div","tm-row");
  top.append(node("strong","",title),button("Fechar",()=>d.close(),"xmark","tm-icon"));
  d.append(top);document.body.append(d);
  d.addEventListener("close",()=>d.remove(),{once:true});
  d.showModal();
  return d;
}
function editValues(app,title,fields) {
  const actor=app.actor;
  const d=popup(title);
  const pending=[];
  for(const [key,label,choices] of fields){
    const read=()=>key.split(".").reduce((v,k)=>v?.[k],actor.system);
    const original=read();
    const {field,input}=numeric(label,original);
    let entry=input;
    if(choices){
      entry=node("select");
      for(const [v,t] of Object.entries(choices)) entry.add(new Option(t,v));
      entry.value=original||"L";input.replaceWith(entry);
    }
    d.append(field);
    pending.push({key,entry,original,read});
  }
  d.append(button("Salvar na ficha",async()=>{
    if(!owned(actor)||!app.isEditable)throw Error("Você não pode editar esta ficha.");
    const changes={};
    for(const {key,entry,original,read} of pending){
      if(!entry.reportValidity())return;
      const next=entry.type==="number"?entry.valueAsNumber:entry.value;
      if(next===(original??0))continue;
      if(read()!==original)throw Error("O valor mudou na mesa. Feche esta janela e confira a ficha.");
      changes["system."+key]=next;
    }
    if(Object.keys(changes).length)await actor.update(changes);
    d.close();
  },"check","tm-primary"));
}
function resourceGrid(app,keys,coins=false){
  const grid=node("div",coins?"tm-grid tm-money":"tm-grid tm-life");
  const s=app.actor.system;
  for(const [key,label] of Object.entries(keys)){
    const path=coins?"dinheiro."+key:key+".value";
    const value=coins?s.dinheiro?.[key]:s[key]?.value;
    if(value==null)continue;
    const max=coins?null:s[key].max;
    const btn=button(label,()=>editValues(app,label,[[path,label]]),null,"tm-meter tm-"+key);
    const amount=node("strong","",value);
    if(max!=null)amount.append(node("small",""," / "+max));
    btn.append(amount);
    btn.setAttribute("aria-label",label+" "+amount.textContent+" · editar");
    btn.style.setProperty("--fill",Math.min(100,Math.max(0,max>0?100*value/max:0))+"%");
    grid.append(btn);
  }
  return grid;
}
function basic(app,body){
  const actor=app.actor,s=actor.system;
  body.append(node("h3","","Energias"),resourceGrid(app,resources));
  const stats=node("div","tm-grid tm-stats");
  for(const [k,l] of [["d_ativa","Def. ativa"],["d_passiva","Def. passiva"]]){
    const v=s[k];pair(stats,l,v?(v.categoria||"")+(v.valor??""):"—");
  }
  pair(stats,"VB",s.vb);pair(stats,"Iniciativa",s.iniciativa);
  const special=app.element[0].querySelector('[data-armor-special="value"]');
  if(Number(special?.value)>0) pair(stats,"Abs. mágica",special.value);
  body.append(stats,node("h3","","Testes de resistência"));
  const resist=node("div","tm-grid tm-resist");
  for(const [k,l,t] of [["rf","Física","Física"],["rm","Magia","Magía"]]){
    const b=button(l,()=>app._dialogResistencia(t),"dice-d20");
    b.append(node("strong","",s[k]??0));resist.append(b);
  }
  body.append(resist,node("h3","","Atributos"),node("p","tm-muted","Toque para rolar. O valor à direita é a coluna do teste."));
  const grid=node("div","tm-grid tm-att");
  for(const [k,l] of Object.entries(attributes)){
    const b=button(l,()=>actor._rollTeste({name:"Atributo",id:k}),"dice-d20");
    b.append(node("strong","",s.valor_teste?.[k]??"—"));grid.append(b);
  }
  body.append(grid);
}
function originalRow(app,item){
  const root=app.element[0];
  return root.querySelector('.sheet-primary tr.item[data-item-id="'+CSS.escape(item.id)+'"]');
}
function consult(item){
  const description=item.type==="Magia"?item.system.efeito:item.system.descricao;
  if(!description||typeof description!=="string")return item.sheet.render(true);
  // Um template inerte evita executar links, scripts ou componentes do texto do item.
  const t=document.createElement("template");
  t.innerHTML=description;
  t.content.querySelectorAll("script,style,iframe,object,template").forEach(e=>e.remove());
  t.content.querySelectorAll("br,p,div,li,h1,h2,h3,tr").forEach(e=>e.after("\n"));
  t.content.querySelectorAll("td,th").forEach(e=>e.after("  "));
  const d=popup(item.name);
  d.append(node("div","tm-description",t.content.textContent.replace(/\n\s*\n/g,"\n\n").trim()),
    button("Abrir item completo",()=>{d.close();item.sheet.render(true);},"book-open"));
}
function description(item,row) {
  const s=item.system;
  switch(item.type){
    case "Habilidade": {
      const total=row?.querySelector("[data-skill-total]");
      if(total?.querySelector(".fa-ban"))return "Exige treino";
      return "Nível "+s.nivel+"  ·  Total "+(total?.textContent.trim()||s.total||0);
    }
    case "Tecnica_Combate":return "Nível "+s.nivel+"  ·  FA "+(s.fa??"—");
    case "Combate":return "Dano 100% "+(s.dano?.d100??"—")+(s.alcance?"  ·  "+s.alcance:"");
    case "Magia":return "Nível "+s.nivel+"  ·  Total "+(s.total?.valor??"—");
    case "Defesa":return "Absorção "+(s.absorcao??"—")+(s.equipado?"  ·  Em uso":"");
    case "Pertence":return "Qtd. "+(s.quant??1)+(s.inTransport?"  ·  Em transporte":"");
    default:return item.type;
  }
}
function card(app,item,tab){
  const row=originalRow(app,item);
  const card=node("div","tm-card");
  const canRoll=tab!=="pertences"&&["Habilidade","Combate","Tecnica_Combate","Magia"].includes(item.type);
  const open=()=>item.sheet.render(true);
  const main=button(item.name,canRoll?()=>item.rollTagmarItem({fromSheet:true}):open,null,"tm-item");
  const info=main.firstChild;
  const label=description(item,row);
  info.append(node("small","",label));
  const img=node("img");img.alt="";img.loading="lazy";img.src=item.img||"icons/svg/item-bag.svg";
  main.prepend(img);
  main.setAttribute("aria-label",(canRoll?"Usar ":"Abrir ")+item.name+" · "+label);
  card.append(main);
  if(item.type==="Magia"){
    card.append(button("Mostrar "+item.name+" no chat",()=>{
      const show=originalRow(app,item)?.querySelector("[data-spell-chat]");
      if(show)return show.click();
      return item.magiaToChat();
    },"comment","tm-icon"));
  }
  if(canRoll)card.append(button("Abrir "+item.name,()=>consult(item),"book-open","tm-icon"));
  if(item.type==="Defesa"&&row?.querySelector(".item-equipa")){
    card.append(button(item.system.equipado?"Desequipar":"Equipar",()=>row.querySelector(".item-equipa").click(),item.system.equipado?"circle-check":"circle","tm-icon"));
  }
  return card;
}
function collection(app,body,state){
  const tab=state.tab,s=app.actor.system;
  if(tab==="combate"){
    const d=s.inf_ataque??{};
    const b=button("Defesa do alvo "+(d.cat_def||"L")+(d.valor_def??0)+"   ·   Bônus "+(d.bonus??0),()=>editValues(app,"Ataque",[
      ["inf_ataque.cat_def","Categoria",{L:"Leve",M:"Média",P:"Pesada"}],
      ["inf_ataque.valor_def","Defesa do alvo"],["inf_ataque.bonus","Bônus ou penalidade"]
    ]),"sliders","tm-wide");
    body.append(b);
    if(game.combats?.size && app._rolarIniciativa)body.append(button("Rolar iniciativa",()=>app._rolarIniciativa(),"dice-d10","tm-wide"));
  }
  if(tab==="pertences")body.append(resourceGrid(app,money,true));
  if(tab==="magia")body.append(node("p","tm-muted","Toque no nome para usar, no balão para mostrar no chat ou no livro para consultar."));
  if(["magia","combate"].includes(tab)&&game.settings.get("core","noCanvas"))
    body.append(node("p","tm-muted","Sem mapa. Para selecionar tokens ou áreas, ative o mapa nas opções da ficha."));
  const input=node("input","tm-search");
  input.type="search";input.placeholder="Buscar em "+views[tab][0].toLowerCase();input.setAttribute("aria-label",input.placeholder);
  input.value=state.search[tab]||"";
  const results=node("div","tm-results");
  const entries=[...app.actor.items].filter(i=>Object.hasOwn(groups[tab],i.type)).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  function filter(){
    state.search[tab]=input.value;
    const q=normalize(input.value);
    results.replaceChildren();
    for(const [type,label] of Object.entries(groups[tab])){
      const items=entries.filter(i=>i.type===type&&normalize(i.name).includes(q));
      if(!items.length)continue;
      const grid=node("div","tm-grid tm-items");
      for(const item of items)grid.append(card(app,item,tab));
      results.append(node("h3","",label+" · "+items.length),grid);
    }
    if(!results.childElementCount)results.append(node("p","tm-muted",q?"Nenhum resultado para essa busca.":"Sem registros nesta aba."));
  }
  input.addEventListener("input",filter);
  body.append(input,results);filter();
}

let launcher, current, ready=false, sheetMode=false;
const apps=new Set();
function mobile(){
  const mode=game.settings.get(game.system.id,modeKey);
  return mode==="mobile" || (mode==="auto" && (innerWidth<=740 ||
    (matchMedia("(any-pointer: coarse)").matches && Math.min(innerWidth,innerHeight)<=1024)));
}
// O aviso permanente de resolução cobre as abas em telas pequenas.
// No modo de toque ele fica nas opções, inclusive com a ficha fechada.
function resolutionWarning(){
  const issue=game.issues?.usabilityIssues?.resolutionTooLow;
  return issue?.message?.startsWith("ERROR.RESOLUTION.") ? game.i18n.format(issue.message,issue.params) : "";
}
function dismissResolutionWarning(){
  const message=resolutionWarning();
  if(!message)return;
  for(const li of document.querySelectorAll("#notifications li.permanent")){
    const id=Number(li.dataset.id);
    if(id>0 && li.firstElementChild?.textContent.trim()===message.trim())ui.notifications.remove(id);
  }
}
const notices=new MutationObserver(dismissResolutionWarning);
function options(){
  const d=popup("Interface do Tagmar");
  const label=node("label","","Modo da ficha");
  const select=node("select");
  for(const [v,name] of Object.entries(modes))select.add(new Option(name,v));
  select.value=game.settings.get(game.system.id,modeKey);
  label.append(select);
  const disable=node("input");disable.type="checkbox";
  disable.checked=game.settings.get("core","noCanvas");
  const check=node("label","tm-check");check.append(disable,"Jogar sem mapa");
  d.append(label,check,node("p","","Só neste navegador. Mudar o mapa recarrega a mesa. Sem mapa, ações que exigem tokens ou áreas podem ficar indisponíveis."),button("Aplicar",async()=>{
    const reload=disable.checked!==game.settings.get("core","noCanvas");
    if(reload&&!window.confirm("O Foundry vai recarregar neste aparelho. Já salvou as alterações abertas?"))return;
    await game.settings.set(game.system.id,modeKey,select.value);
    if(reload)await game.settings.set("core","noCanvas",disable.checked);
    d.close();
    if(reload)window.location.reload();
  },"check","tm-primary"));
  const notice=resolutionWarning();
  if(sheetMode && notice)d.append(node("p","",notice));
}
function pick(){
  const d=popup("Meus personagens");
  const choices=[...game.actors].filter(owned).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  if(!choices.length)d.append(node("p","","Peça ao mestre para atribuir um personagem à sua conta e permitir que você controle a ficha."));
  for(const actor of choices)d.append(button(actor.name,()=>{d.close();openActor(actor);},"user"));
  d.append(button("Opções da interface",()=>{d.close();options();},"gear"));
}
function openActor(actor){
  if(!owned(actor))return pick();
  const app=actor.sheet;
  const root=app.element?.[0];
  if(root?.classList.contains("tm-sheet")){
    root.classList.remove("tm-away");app.bringToTop();current=app;syncLauncher();
  }else app.render(true);
}
function syncLauncher(){
  if(!launcher)return;
  launcher.hidden=!sheetMode || [...apps].some(a=>a.element?.[0]?.matches(".tm-sheet:not(.tm-away)"));
}
function leave(app,chat){
  app.element[0].classList.add("tm-away");
  current=app;syncLauncher();
  if(chat){
    ui.sidebar.changeTab("chat","primary");ui.sidebar.expand();
    document.body.classList.add("tm-chat");
  }else{
    document.body.classList.remove("tm-chat");
    if(ui.sidebar.expanded)ui.sidebar.collapse();
  }
}
function mount(app){
  const win=app.element?.[0];
  const content=win?.querySelector(":scope > .window-content");
  const actor=app.actor;
  if(!content)return;
  const eligible=sheetMode&&owned(actor)&&app.isEditable&&typeof app._dialogResistencia==="function"&&content.querySelector(".sheet-primary");
  content.querySelector(":scope > .tm-page")?.remove();
  if(!eligible){
    win.classList.remove("tm-sheet","tm-away","tm-effects");
    apps.delete(app);syncLauncher();return;
  }
  apps.add(app);
  const state=states.get(app)??{tab:"basico",search:{},scroll:{}};
  states.set(app,state);
  const page=node("div","tm-page");
  const top=node("div","tm-top");
  const title=button(actor.name,pick,null,"tm-name");
  const photo=node("img");photo.alt="";photo.src=/\.(webm|mp4)(\?|$)/i.test(actor.img)?"icons/svg/mystery-man.svg":actor.img||"icons/svg/mystery-man.svg";
  title.firstChild.append(node("small","", [actor.system.profissao,actor.system.raca,"Estágio "+actor.system.estagio].filter(Boolean).join(" · ")));
  title.prepend(photo);
  top.append(title,button("Opções",options,"gear","tm-icon"),button("Ver mesa",()=>leave(app,false),"map","tm-icon"),button("Fechar ficha",()=>app.close(),"xmark","tm-icon"));
  const nav=node("div","tm-nav");
  const body=node("div","tm-body");
  const choose=key=>{
    state.tab=key;
    for(const b of nav.children)b.setAttribute("aria-pressed",String(b.dataset.view===key));
    body.replaceChildren();
    win.classList.toggle("tm-effects",key==="efeitos");
    if(key==="basico")basic(app,body);
    else if(key==="efeitos"){
      if(app._tabs?.[0]?.active!=="efeitos")app._tabs?.[0]?.activate("efeitos",{triggerCallback:false});
      body.append(node("h3","","Efeitos ativos"));
      const list=[...actor.effects??[]].filter(e=>!e.disabled&&!e.isSuppressed);
      for(const e of list)body.append(node("div","tm-status",e.name));
      if(!content.querySelector('.sheet-primary .tab[data-tab="efeitos"]')&&!list.length)body.append(node("p","tm-muted","Nenhum efeito registrado."));
    }else collection(app,body,state);
    body.scrollTop=state.scroll[key]||0;
  };
  for(const [key,[label,symbol]] of Object.entries(views)){
    const b=button(label,()=>choose(key),symbol);b.dataset.view=key;nav.append(b);
  }
  nav.append(button("Chat",()=>leave(app,true),"comments"));
  body.addEventListener("scroll",()=>{if(body.isConnected)state.scroll[state.tab]=body.scrollTop;},{passive:true});
  page.append(top,nav,body);content.prepend(page);
  choose(state.tab);
  win.classList.add("tm-sheet");
  if(!win.classList.contains("tm-away")){
    current=app;
    document.body.classList.remove("tm-chat");
  }
  syncLauncher();
}
function reflow(){
  if(!ready)return;
  const before=sheetMode;
  sheetMode=mobile();
  if(sheetMode===before)return;
  document.body.classList.toggle("tm-mobile",sheetMode);
  notices.disconnect();
  const list=document.querySelector("#notifications");
  if(sheetMode && list){
    notices.observe(list,{childList:true});
    dismissResolutionWarning();
  }
  if(!sheetMode)document.body.classList.remove("tm-chat");
  for(const app of Object.values(ui.windows??{}))if(app.actor?.type==="Personagem"&&typeof app._dialogResistencia==="function")mount(app);
  syncLauncher();
}
Hooks.once("init",()=>{
  game.settings.register(game.system.id,modeKey,{
    name:"Modo da ficha de personagem",hint:"Automático usa a ficha de toque em telas pequenas e tablets. A escolha vale neste navegador.",
    scope:"client",config:true,type:String,choices:modes,default:"auto",onChange:reflow
  });
});
Hooks.on("renderActorSheet",app=>{
  if(!ready||app.actor?.type!=="Personagem"||(!sheetMode&&!apps.has(app)))return;
  mount(app);
});
Hooks.on("closeActorSheet",app=>{
  apps.delete(app);
  if(app===current)current=null;
  syncLauncher();
});
Hooks.once("ready",()=>{
  const css=node("link");css.rel="stylesheet";css.href=new URL("./mobile-player.css",import.meta.url).href;
  document.head.append(css);
  launcher=node("div","tm-launch");launcher.hidden=true;
  launcher.append(button("Ficha",()=>{
    document.body.classList.remove("tm-chat");
    const previous=current?.actor;
    if(owned(previous))return openActor(previous);
    if(owned(game.user.character))return openActor(game.user.character);
    const chars=[...game.actors].filter(owned);
    if(chars.length===1)openActor(chars[0]);else pick();
  },"user"),button("Opções da ficha",options,"gear","tm-icon"));
  document.body.append(launcher);
  ready=true;reflow();
  window.addEventListener("resize",reflow);
  if(sheetMode&&owned(game.user.character)&&!game.user.isGM)openActor(game.user.character);
});
