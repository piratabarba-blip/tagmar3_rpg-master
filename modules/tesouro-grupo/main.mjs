import {ID,KEY,get,isChest,isHero,isLoot,qty,available,types,access,coins,totals,money,division,fmt,check,owns,newChest,execute,allowed} from "./ledger.mjs";
const {ApplicationV2,DialogV2}=foundry.applications.api;
const esc=v=>foundry.utils.escapeHTML(String(v??""));
const compare=(a,b)=>a.localeCompare(b,"pt-BR",{numeric:true,sensitivity:"base"});
const ordered=actors=>actors.sort((a,b)=>compare(a.name,b.name));
const fold=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const listChests=()=>ordered(game.actors.filter(a=>allowed(game.user,a,"view")));
const option=(key,label,selected)=>`<option value="${esc(key)}" ${selected?"selected":""}>${esc(label)}</option>`;
const img=i=>`<img src="${esc(i.img)}" alt="" draggable="false">`;
const icon=cls=>`<i class="fa-solid fa-${cls}" aria-hidden="true"></i>`;
const btn=(cmd,label,glyph,attr="")=>`<button type="button" data-do="${cmd}" ${attr}>${icon(glyph)}${label}</button>`;
const safe=fn=>Promise.resolve().then(fn).catch(e=>{console.warn("Tesouro",e);ui.notifications.warn(esc(e.message));});
const ask=(title,content,label,read,render)=>DialogV2.wait({
  window:{title,icon:"fa-solid fa-box-open"},position:{width:432},content:`<div class="tt-form">${content}</div>`,
  buttons:[{action:"confirm",label,default:true,callback:(_e,b)=>read(b.form)},
           {action:"cancel",label:"Cancelar",callback:()=>false}],rejectClose:false,render
});
const amounts=balance=>`<div class="tt-amount">${Object.entries(coins).map(([key,title])=>
  `<label>${title}<input name="${key}" required type="number" min="0" step="1" value="${balance[key]}"></label>`).join("")}</div>`;
const readAmounts=form=>totals(k=>form.elements[k].valueAsNumber);
const setupFields=(name,mode)=>`<label>Nome do baú<input name="chestName" maxlength="64" required value="${esc(name)}"></label>
  <label>Acesso<select name="mode">${Object.entries(access).map(([k,v])=>option(k,v,mode===k)).join("")}</select></label>`;
const weight=item=>Math.max(0,Number(item.system.peso)||0)*qty(item);
const kg=n=>n.toLocaleString("pt-BR",{maximumFractionDigits:3})+" kg";

let app,queue=Promise.resolve();
function enqueue(user,req){
  const job=queue.then(()=>execute(user,req));
  queue=job.catch(()=>{});
  return job;
}
// O autor da ação vem do evento do servidor. A mensagem não fornece dados de itens ou saldos finais.
function handleRequest(msg,options,userId){
  const req=msg.flags.world?.[KEY];
  if(!req||!game.users.activeGM?.isSelf||req.gm!==game.user.id||!msg.whisper.includes(game.user.id))return;
  const sender=game.users.get(userId);
  if(!sender||sender.id!==msg.author?.id)return;
  const finish=text=>msg.update({content:"<strong>Tesouro do Grupo</strong><p>"+esc(text)+"</p>",["flags.world."+KEY]:new foundry.data.operators.ForcedDeletion()});
  safe(()=>enqueue(sender,req).then(finish,e=>finish("Operação recusada. "+e.message)));
}
async function request(req){
  const gm=game.users.activeGM;
  check(gm,"É preciso ter um mestre conectado para movimentar o tesouro.");
  if(gm.isSelf){
    const result=await enqueue(game.user,req);
    ui.notifications.info(esc(result));
  }else{
    await ChatMessage.create({whisper:[gm.id,game.user.id],content:"Tesouro do Grupo · solicitação enviada ao mestre.",
      flags:{world:{[KEY]:{...req,gm:gm.id}}}});
  }
}
function splitDialog(chest){
  const heroes=ordered(game.actors.filter(a=>a.type==="Personagem"));
  check(heroes.length,"Crie uma ficha de personagem para receber a divisão.");
  const assigned=new Set(game.users.filter(u=>!u.isGM&&u.character).map(u=>u.character.id));
  const balance=money(chest);
  const content=`<p>${esc(chest.name)} · ${fmt(balance)}</p>
    <input placeholder="Buscar personagem" aria-label="Buscar personagem" type="search">
    <div class="tt-picks">${heroes.map(a=>`<label> <input type="checkbox" value="${a.id}" ${assigned.has(a.id)?"checked":""}>${img(a)}<span>${esc(a.name)}</span></label>`).join("")}</div>
    <div class="tt-pick-actions">${btn("assigned","Dos jogadores","users")}${btn("none","Limpar","xmark")}</div>
    <output aria-live="polite"></output>`;
  const selected=root=>Array.from(root.querySelectorAll('.tt-picks input:checked'),i=>i.value);
  return ask("Dividir moedas",content,"Confirmar divisão",form=>({ids:selected(form)}),(_e,dlg)=>{
    const root=dlg.element;
    const update=()=>{
      const n=selected(root).length;
      const shares=n&&division(balance,n);
      root.querySelector("output").innerText=n?`${n} ficha(s) · ${fmt(shares.each)} por ficha\nFica no baú · ${fmt(shares.left)}`:"Selecione as fichas que recebem moedas.";
      root.querySelector('[data-action="confirm"]').disabled=!n||!Object.values(shares.each).some(Boolean);
    };
    root.querySelector("input[type=search]").oninput=e=>{
      for(const row of root.querySelectorAll(".tt-picks label"))row.hidden=!fold(row.textContent).includes(fold(e.target.value));
    };
    for(const b of root.querySelectorAll("[data-do]"))b.onclick=()=>{
      for(const i of root.querySelectorAll(".tt-picks input"))i.checked=b.dataset.do==="assigned"&&assigned.has(i.value);
      update();
    };
    root.querySelector(".tt-picks").onchange=update;
    update();
  });
}
function heroPicker(selected){
  return `<div class="tt-picker">
    <button type="button" id="tt-actor" data-key="hero" aria-haspopup="dialog" aria-expanded="false" aria-controls="tt-choices" ${selected?"":"disabled"}>
      <span>${esc(selected?.name??"Sem ficha")}</span>${icon("chevron-down")}</button>
    <div id="tt-choices" role="dialog" aria-label="Escolher ficha" hidden>
      <input type="search" placeholder="Buscar ficha pelo nome" aria-label="Buscar ficha pelo nome" autocomplete="off">
      <div class="tt-tree"></div>
    </div>
  </div>`;
}

function bindHeroes(box,app){
  const trigger=box.querySelector("[data-key=hero]"),popup=box.querySelector("#tt-choices");
  const input=popup.querySelector("input"),tree=popup.querySelector(".tt-tree");
  let groups,open=new Set(),closed=new Set();
  function collect(){
    const roots=new Map();
    for(const a of ordered(game.actors.filter(a=>owns(game.user,a)))){
      const path=[],seen=new Set();
      for(let f=a.folder;f?.id&&!seen.has(f.id);f=f.folder){
        seen.add(f.id);
        if(f.visible!==false)path.unshift(f);
      }
      path.unshift({id:a.type,name:a.type==="Personagem"?"Personagens":"PNJs"});
      let children=roots,group,key="";
      for(const f of path){
        key+="/"+f.id;
        if(!children.has(key))children.set(key,{key,name:f.name,children:new Map(),actors:[]});
        group=children.get(key);
        children=group.children;
      }
      group.actors.push({id:a.id,name:a.name,search:fold(a.name)});
    }
    return roots;
  }
  function draw(){
    const terms=fold(input.value).trim().split(/\s+/).filter(Boolean);
    const filtering=terms.length>0;
    function branch(group,depth){
      const children=[...group.children.values()].sort((a,b)=>compare(a.name,b.name)).map(g=>branch(g,depth+1));
      const matches=group.actors.filter(a=>terms.every(t=>a.search.includes(t)));
      const count=children.reduce((s,g)=>s+g.count,matches.length);
      if(!count)return {count,html:""};
      const expanded=filtering?!closed.has(group.key):open.has(group.key);
      let html=`<button type="button" data-group="${esc(group.key)}" aria-expanded="${expanded}" style="--nest:${depth}">
        ${icon(expanded?"folder-open":"folder")}<span>${esc(group.name)}</span><small>${count}</small>${icon(expanded?"chevron-down":"chevron-right")}</button>`;
      if(expanded){
        html+=children.map(g=>g.html).join("");
        html+=matches.map(a=>`<button type="button" data-hero="${esc(a.id)}" style="--nest:${depth+1}" aria-pressed="${app.character===a.id}">
          ${icon("user")}<span>${esc(a.name)}</span>${app.character===a.id?icon("check"):""}</button>`).join("");
      }
      return {count,html};
    }
    tree.innerHTML=["/Personagem","/NPC"].filter(k=>groups.has(k)).map(k=>branch(groups.get(k),0).html).join("")||
      '<p role="status">Nenhuma ficha encontrada.</p>';
  }
  function close(focus=false){
    popup.hidden=true;
    trigger.setAttribute("aria-expanded","false");
    if(focus)trigger.focus({preventScroll:true});
  }
  trigger.onclick=()=>{
    if(!popup.hidden)return close();
    groups=collect();input.value="";closed.clear();
    if(groups.size===1)open.add(groups.keys().next().value);
    popup.hidden=false;trigger.setAttribute("aria-expanded","true");
    draw();tree.scrollTop=0;input.focus({preventScroll:true});
  };
  input.oninput=()=>{closed.clear();draw();tree.scrollTop=0;};
  tree.onclick=e=>{
    const b=e.target.closest("button");
    if(!b)return;
    if(b.dataset.group){
      const key=b.dataset.group,set=input.value.trim()?closed:open;
      set.has(key)?set.delete(key):set.add(key);
      const scroll=tree.scrollTop;
      // Mover o foco antes de substituir a linha evita fechar o seletor.
      input.focus({preventScroll:true});draw();tree.scrollTop=scroll;
      Array.from(tree.querySelectorAll("[data-group]")).find(n=>n.dataset.group===key)?.focus({preventScroll:true});
    }else{
      const a=game.actors.get(b.dataset.hero);
      if(owns(game.user,a)){
        app.character=a.id;
        trigger.querySelector("span").textContent=a.name;
      }
      close(true);
    }
  };
  box.onkeydown=e=>{
    if(popup.hidden)return;
    if(e.key==="Escape"){e.stopPropagation();e.preventDefault();close(true);return;}
    if(e.target===input&&e.key==="Enter"){
      e.preventDefault();e.stopPropagation();
      tree.querySelector(input.value.trim()?"[data-hero]":"[data-group]")?.click();return;
    }
    if(!["ArrowDown","ArrowUp"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const rows=[input,...tree.querySelectorAll("button")],idx=rows.indexOf(e.target);
    const next=rows[Math.max(0,Math.min(rows.length-1,idx+(e.key==="ArrowDown"?1:-1)))];
    next.focus({preventScroll:true});next.scrollIntoView({block:"nearest"});
  };
  box.addEventListener("focusout",e=>{if(!box.contains(e.relatedTarget))close();});
}

class Treasury extends ApplicationV2 {
  static DEFAULT_OPTIONS={id:ID,tag:"section",classes:["tt-window"],window:{title:"Tagmar · Tesouro do Grupo",icon:"fa-solid fa-box-open",resizable:true},position:{width:740,height:665}};
  current=null; character=null; search=""; filter=""; sort="name"; desc=false; pending=false;
  get chest(){return listChests().find(c=>c.id===this.current);}
  choose(id){this.current=id;this.filter=this.search="";this.render({force:true});}
  async change(cmd,extra={}){
    if(this.pending)return;
    this.pending=true;
    try{
      const c=this.chest;
      if(cmd==="new"&&game.user.isGM){
        const conf=await ask("Criar baú",setupFields(c?"":"Tesouro do grupo","group"),"Criar baú",f=>[f.elements.chestName.value,f.elements.mode.value]);
        if(Array.isArray(conf)){const created=await newChest(...conf);this.choose(created.id);}
        return;
      }
      check(c,"Escolha um baú.");
      const state=get(c),base={chestId:c.id,rev:state.rev,action:cmd};
      if(cmd==="history"){
        await DialogV2.wait({window:{title:"Histórico · "+c.name},position:{width:470},content:`<section class="tt-log">${state.log.map(row=>`<article><small>${esc(row.by)} · ${new Date(row.when).toLocaleString("pt-BR")}</small><div>${esc(row.note)}</div></article>`).join("")||"Nenhuma movimentação."}</section>`,buttons:[{action:"close",label:"Fechar"}],rejectClose:false});
        return;
      }
      let answer;
      if(cmd==="setup"){
        answer=await ask("Configurar baú",setupFields(c.name,state.access)+"<strong>Saldo do baú após o ajuste</strong>"+amounts(money(c)),"Salvar",
          f=>({name:f.elements.chestName.value,access:f.elements.mode.value,amount:readAmounts(f)}));
      }else if(cmd==="split")answer=await splitDialog(c);
      else if(cmd==="give"||cmd==="receive"){
        const hero=game.actors.get(this.character);
        check(owns(game.user,hero),"Selecione a ficha primeiro.");
        const entry=cmd==="give",from=entry?hero:c,to=entry?c:hero;
        answer=await ask(entry?"Depositar moedas":"Retirar moedas",`<strong>${esc(from.name)} → ${esc(to.name)}</strong>
          <p>Disponível · ${fmt(money(from))}</p>${amounts(totals(()=>0))}`,entry?"Depositar":"Retirar",f=>({actorId:hero.id,amount:readAmounts(f)}));
      }else{
        const item=extra.item,hero=extra.hero;
        check(isLoot(item),"Arraste um pertence, arma, defesa ou transporte.");
        if(cmd!=="copy")check(owns(game.user,hero),"Selecione uma ficha que você controla.");
        check(allowed(game.user,c,cmd),"Você não pode movimentar esse baú.");
        const stock=available(item);
        check(Number.isSafeInteger(stock)&&stock>0,"Informe uma quantidade positiva no item de origem.");
        const title=cmd==="put"?"Depositar":cmd==="take"?"Retirar":"Copiar";
        const origin=cmd==="take"?c.name:hero?.name??"Acervo";
        const dest=cmd==="take"?hero.name:c.name;
        const amount=await ask(title+" item",`<div class="tt-preview">${img(item)}<strong>${esc(item.name)}</strong></div>
          <p>${esc(origin)} → ${esc(dest)}</p><label>Quantidade · até ${stock}<input name="count" type="number" step="1" required min="1" max="${stock}" value="${stock}" ${stock===1?"readonly":""}></label>`,title,f=>f.elements.count.valueAsNumber);
        if(!Number.isSafeInteger(amount))return;
        answer=cmd==="copy"?{uuid:item.uuid,count:amount}:{actorId:hero.id,itemId:item.id,count:amount};
        if(hero)this.character=hero.id;
      }
      if(answer&&typeof answer==="object")await request({...base,...answer});
    }finally{this.pending=false;if(this.rendered)this.render();}
  }
  rows(){
    const items=this.chest?.items.filter(isLoot)??[];
    const filtered=items.filter(i=>(!this.filter||i.type===this.filter)&&fold(i.name).includes(fold(this.search)));
    const field={type:i=>types[i.type],name:i=>i.name,qty,weight}[this.sort];
    filtered.sort((a,b)=>((typeof field(a)==="number"?field(a)-field(b):compare(field(a),field(b)))||compare(a.name,b.name))*(this.desc?-1:1));
    const take=allowed(game.user,this.chest,"take");
    return filtered.map(i=>`<div class="tt-row" draggable="${take}" data-entry="${i.id}">
      <div>${img(i)}<span>${esc(i.name)}</span></div><span>${types[i.type]}</span><b>${qty(i)}</b><span>${kg(weight(i))}</span>
      ${take?btn("take","","arrow-up-right-from-square",'title="Retirar para a ficha selecionada" aria-label="Retirar"'):""}</div>`).join("")||
      `<div class="tt-empty">${icon(items.length?"magnifying-glass":"box-open")}${items.length?"Nenhum item com esse filtro.":"O baú está vazio."}</div>`;
  }
  async _renderHTML(){
    const chests=listChests(),heroes=ordered(game.actors.filter(a=>owns(game.user,a))),gm=game.user.isGM;
    if(!this.chest)this.current=chests[0]?.id;
    const c=this.chest;
    if(!heroes.some(a=>a.id===this.character))this.character=heroes.find(a=>a.id===game.user.character?.id)?.id??heroes[0]?.id;
    const create=gm?btn("new","Novo baú","plus"):"";
    if(!c)return `<div class="tt-welcome">${icon("box-open")}<h2>Tesouro do Grupo</h2>
      <p>${gm?"Crie um baú para guardar moedas e pertences.":"O mestre ainda não compartilhou um baú."}</p>${create}</div>`;
    const balance=money(c),can=action=>allowed(game.user,c,action);
    const items=c.items.filter(isLoot),totalWeight=items.reduce((sum,i)=>sum+weight(i),0);
    const units=items.reduce((sum,i)=>sum+qty(i),0);
    return `<div class="tt-top">${icon("box-open")}<select aria-label="Baú" data-key="chest">${chests.map(a=>option(a.id,a.name,c.id===a.id)).join("")}</select>
      ${create}${gm?btn("setup","","gear",'title="Configurar acesso e saldo" aria-label="Configurar baú"'):""}${btn("history","","clock-rotate-left",'title="Histórico" aria-label="Histórico"')}</div>
      <div class="tt-coins">${Object.entries(coins).map(([k,v])=>`<div class="tt-${k}">${icon("coins")}<span>${v}</span><b>${balance[k].toLocaleString("pt-BR")}</b></div>`).join("")}</div>
      <div class="tt-tools">${can("give")?btn("give","Depositar","arrow-down"):""}${can("receive")?btn("receive","Retirar","arrow-up"):""}
      ${gm?btn("split","Dividir moedas","users"):""}</div>
      <div class="tt-hero">${icon("user")}<label for="tt-actor">Ficha</label>${heroPicker(heroes.find(a=>a.id===this.character))}
      ${heroes.length?btn("sheet","Abrir ficha","address-book"):""}</div>
      <div class="tt-search"><input type="search" placeholder="Buscar um pertence" aria-label="Buscar um pertence" value="${esc(this.search)}">
      <select aria-label="Filtrar por tipo" data-key="filter">${option("","Todos os tipos",!this.filter)+Object.entries(types).map(([k,v])=>option(k,v,this.filter===k)).join("")}</select></div>
      <div class="tt-table"><div class="tt-head">${Object.entries({name:"Nome",type:"Tipo",qty:"Qtd.",weight:"Peso"}).map(([k,v])=>`<button type="button" data-sort="${k}">${v}${this.sort===k?icon(this.desc?"caret-down":"caret-up"):""}</button>`).join("")}</div>
      <div class="tt-body">${this.rows()}</div></div>
      <footer><span>${can("put")?"Arraste da ficha para o baú"+(can("take")?" ou do baú para a ficha.":"."):"Somente consulta."}</span><b>${units} un. · ${kg(totalWeight)}</b></footer>`;
  }
  _replaceHTML(html,content){
    content.innerHTML=html;
    const query=s=>content.querySelector(s);
    content.onclick=e=>{
      const sort=e.target.closest("[data-sort]")?.dataset.sort;
      if(sort){this.desc=this.sort===sort&&!this.desc;this.sort=sort;this.render();return;}
      const cmd=e.target.closest("[data-do]")?.dataset.do;
      if(!cmd)return;
      const hero=game.actors.get(this.character);
      if(cmd==="sheet"){if(hero)hero.sheet.render(true);return;}
      const item=this.chest?.items.get(e.target.closest("[data-entry]")?.dataset.entry);
      safe(()=>this.change(cmd,{hero,item}));
    };
    if(!this.chest){content.ondragstart=content.ondragover=content.ondragleave=content.ondrop=null;return;}
    query('[data-key="chest"]').onchange=e=>this.choose(e.target.value);
    bindHeroes(query(".tt-picker"),this);
    query(".tt-search input").oninput=e=>{this.search=e.target.value;query(".tt-body").innerHTML=this.rows();};
    query('[data-key="filter"]').onchange=e=>{this.filter=e.target.value;query(".tt-body").innerHTML=this.rows();};
    content.ondragstart=e=>{
      const entry=e.target.closest("[data-entry]");
      if(entry)e.dataTransfer.setData("text/plain",JSON.stringify({type:ID,chest:this.current,itemId:entry.dataset.entry}));
    };
    content.ondragover=e=>{e.preventDefault();content.classList.add("tt-over");};
    content.ondragleave=e=>{if(!content.contains(e.relatedTarget))content.classList.remove("tt-over");};
    content.ondrop=e=>{
      e.preventDefault();e.stopPropagation();content.classList.remove("tt-over");
      const data=readDrag(e);
      if(data?.type!=="Item"||!data.uuid)return;
      const dest=this.current;
      safe(async()=>{
        const item=await fromUuid(data.uuid),hero=item?.parent;
        check(this.current===dest,"O baú selecionado mudou. Arraste o item de novo.");
        check(!hero||game.actors.get(hero.id)===hero,"Arraste a partir da ficha original no diretório de atores.");
        await this.change(hero?"put":"copy",{item,hero});
      });
    };
  }
}
function openTreasury(id){
  if(!app)app=new Treasury();
  if(id)app.choose(id);else app.render({force:true});
  if(app.rendered)app.bringToFront();
  return app;
}
function readDrag(e){try{return JSON.parse(e.dataTransfer.getData("text/plain"));}catch{return null;}}
const wired=new WeakSet();
function wireSheet(sheet,html){
  const a=sheet.actor??sheet.object;
  if(isChest(a)){
    if(allowed(game.user,a,"view")){sheet.close();openTreasury(a.id);}
    return;
  }
  if(!owns(game.user,a)||sheet.isEditable===false)return;
  const root=html[0]??html;
  const line=root.querySelector('[name="system.dinheiro.mo"]')?.closest("div")??root.querySelector(".tab.pertences .row .col-md-11");
  if(line&&!line.querySelector(".tt-open")){
    const link=document.createElement("a");
    link.className="tt-open mediaeval";link.tabIndex=0;link.role="button";
    link.innerHTML=icon("box-open")+" Tesouro";
    link.onclick=()=>{if(!app)app=new Treasury();app.character=a.id;openTreasury();};
    link.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();link.click();}};
    if(line.classList.contains("col-md-11"))line.prepend(link);
    else line.append(link);
  }
  for(const row of root.querySelectorAll(".item[data-item-id]")){
    const item=a.items.get(row.dataset.itemId);
    if(!isLoot(item)||wired.has(row))continue;
    wired.add(row);row.draggable=true;
    row.addEventListener("dragstart",e=>{
      if(e.target.closest(".dragable"))return;
      e.dataTransfer.setData("text/plain",JSON.stringify(item.toDragData()));
    });
  }
  if(wired.has(root))return;
  wired.add(root);
  root.addEventListener("dragover",e=>{if(app?.rendered)e.preventDefault();},true);
  root.addEventListener("drop",e=>{
    const data=readDrag(e);
    if(data?.type!==ID)return;
    e.preventDefault();e.stopImmediatePropagation();
    safe(()=>{
      check(app?.rendered&&app.current===data.chest,"Abra o baú de origem novamente.");
      return app.change("take",{hero:a,item:app.chest?.items.get(data.itemId)});
    });
  },true);
}
function refresh(){if(app?.rendered&&!app.pending)app.render();}
function addControl(controls){
  const tokens=controls.tokens?.tools;
  if(tokens&&!tokens[ID])tokens[ID]={name:ID,title:"Tesouro do Grupo",icon:"fa-solid fa-box-open",order:Object.keys(tokens).length,button:true,onChange:()=>openTreasury()};
}
export function registerGroupTreasure(){
  if(game.tagmar.tesouroGrupo)return;
  game.settings.register(game.system.id,"tesouroGrupo",{
    name:"Tesouro do Grupo",
    hint:"Mostra os baús nas ferramentas de tokens e nas fichas. Desativar conserva os baús e seus saldos.",
    scope:"world",config:true,type:Boolean,default:true,requiresReload:true
  });
  if(!game.settings.get(game.system.id,"tesouroGrupo"))return;
  // Se ainda houver uma cópia ativa do módulo antigo, evite dois processadores de transferências.
  if(game.modules.get(ID)?.active){
    Hooks.once("ready",()=>{if(game.user.isGM)ui.notifications.warn("Desative o módulo antigo Tesouro do Grupo para usar a versão nativa.");});
    return;
  }
  game.tagmar.tesouroGrupo=Object.freeze({open:openTreasury});
  Hooks.on("createChatMessage",handleRequest);
  Hooks.on("getSceneControlButtons",addControl);
  for(const hook of ["createActor","updateActor","deleteActor"])Hooks.on(hook,a=>{if(isChest(a)||isHero(a))refresh();});
  for(const hook of ["createItem","updateItem","deleteItem"])Hooks.on(hook,item=>{if(isChest(item.parent))refresh();});
  Hooks.on("renderActorSheet",wireSheet);
}

