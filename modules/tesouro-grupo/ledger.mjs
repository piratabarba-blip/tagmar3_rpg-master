export const ID = "tagmar-tesouro";
export const KEY = "tagmarTesouro";
export const types = {Pertence:"Pertence", Combate:"Arma", Defesa:"Defesa", Transporte:"Transporte", Arma_Guerra:"Arma de guerra"};
export const coins = {mo:"Ouro", mp:"Prata", mc:"Cobre"};
export const access = {group:"Grupo · depositar e retirar",deposit:"Grupo · só depositar",view:"Grupo · só consultar",private:"Só o mestre"};
export const get = actor => actor?.flags?.world?.[KEY];
export const isChest = actor => actor?.type==="Inventario" && get(actor)?.version===1;
export const isHero = actor => ["Personagem","NPC"].includes(actor?.type);
export const isLoot = item => Object.hasOwn(types,item?.type);
export const qty = item => item.type==="Pertence" ? Number(item.system.quant) : 1;
export const available = item => !item.parent && qty(item)===0 ? 1 : qty(item);
export const totals = fn => Object.fromEntries(Object.keys(coins).map(k=>[k,fn(k)]));
export const money = actor => totals(k=>integer(Number((isChest(actor)?get(actor).coins:actor.system.dinheiro)?.[k]??0)));
export const fmt = amounts => Object.keys(coins).filter(k=>amounts[k]).map(k=>amounts[k]+" "+k.toUpperCase()).join(" · ")||"0 moedas";
export function check(ok,text){if(!ok)throw Error(text);}
function integer(n){
  check(Number.isSafeInteger(n)&&n>=0,"Confira os valores. Use números inteiros positivos ou zero.");
  return n;
}
export function division(balance,n){
  check(integer(n)>0,"Selecione pelo menos uma ficha.");
  return {each:totals(k=>Math.floor(integer(balance[k])/n)),left:totals(k=>balance[k]%n)};
}
export function allowed(user,chest,action){
  if(!isChest(chest))return false;
  if(user.isGM)return true;
  const mode=get(chest).access;
  if(!["group","view","deposit"].includes(mode)||!chest.testUserPermission(user,"OBSERVER"))return false;
  return action==="view"||(["group","deposit"].includes(mode)&&["put","give"].includes(action))||
    (mode==="group"&&["take","receive"].includes(action));
}
export function owns(user,a){return isHero(a)&&a.testUserPermission(user,"OWNER");}
export function config(name,mode){
  check(typeof name==="string"&&name.trim()&&name.length<=64&&Object.hasOwn(access,mode),"Confira o nome e o acesso do baú.");
  return {name:name.trim(),ownership:{default:mode==="private"?0:2}};
}
export function newChest(name,mode){
  return Actor.create({...config(name,mode),type:"Inventario",img:"icons/svg/chest.svg",
    flags:{world:{[KEY]:{version:1,rev:0,coins:totals(()=>0),access:mode,log:[]}}}},{renderSheet:false});
}
const flagPath="flags.world."+KEY;
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
function unpack(item,count){
  const data=item.toObject();
  for(const key of ["_id","_stats","folder","sort","ownership"])delete data[key];
  if(item.type==="Pertence"){data.system.quant=count;data.system.inTransport=false;}
  if(item.type==="Defesa")data.system.equipado=false;
  return data;
}
function move(source,destination,count,copy=false){
  check(isLoot(source),"Escolha um pertence, uma arma, uma defesa ou um transporte.");
  const stock=integer(available(source));
  check(integer(count)>0&&count<=stock,"Quantidade indisponível. Confira a ficha de origem.");
  const data=unpack(source,count);
  const stack=source.type==="Pertence"&&destination.items.find(i=>i.type==="Pertence"&&!i.system.inTransport&&
    i.name===data.name&&same(unpack(i,count),data));
  const ops=[];
  if(!copy){
    const parent=source.parent;
    ops.push(count===stock?{documentName:"Item",action:"delete",parent,ids:[source.id]}:
      {documentName:"Item",action:"update",parent,updates:[{_id:source.id,"system.quant":stock-count}]});
  }
  ops.push(stack?{documentName:"Item",action:"update",parent:destination,
      updates:[{_id:stack.id,"system.quant":integer(integer(qty(stack))+count)}]}:
    {documentName:"Item",action:"create",parent:destination,data:[data]});
  return ops;
}
function credit(a,delta,sign){
  const was=money(a);
  const update={_id:a.id};
  for(const k of Object.keys(coins)){
    if(!delta[k])continue;
    check(was[k]+sign*delta[k]>=0,"Saldo insuficiente na ficha.");
    update["system.dinheiro."+k]=integer(was[k]+sign*delta[k]);
  }
  return update;
}
const nonzero=values=>Object.values(values).some(n=>n>0);
export async function execute(user,req){
  check(game.user.isGM&&user&&req,"Aguarde a conexão do mestre.");
  const {action,chestId,actorId,count}=req;
  const chest=game.actors.get(chestId);
  check(allowed(user,chest,action),"Baú indisponível ou acesso insuficiente.");
  const state=get(chest);
  check(req.rev===state.rev,"O baú mudou. Confira o saldo e tente de novo.");
  const hero=game.actors.get(actorId);
  let next=money(chest),note;
  const patch={_id:chest.id},updates=[patch],ops=[];
  if(["put","take","give","receive"].includes(action))check(owns(user,hero),"Escolha uma ficha que você controla.");
  if(action==="put"||action==="take"){
    const deposit=action==="put",src=deposit?hero:chest,dst=deposit?chest:hero;
    const item=src.items.get(req.itemId);
    check(item&&item.parent===src,"O item já saiu da origem.");
    ops.push(...move(item,dst,count));
    note=hero.name+(deposit?" depositou ":" retirou ")+count+" × "+item.name;
  }else if(action==="copy"&&user.isGM){
    const item=await fromUuid(req.uuid);
    check(item?.documentName==="Item"&&!item.parent&&isLoot(item),"Arraste um item do mundo ou do compêndio.");
    ops.push(...move(item,chest,count,true));
    note="Adicionado do acervo · "+count+" × "+item.name;
  }else if(action==="give"||action==="receive"){
    const value=totals(k=>integer(req.amount?.[k])),sign=action==="give"?1:-1;
    check(nonzero(value),"Informe a quantidade de moedas.");
    next=totals(k=>{const n=next[k]+sign*value[k];check(n>=0,"O baú não tem esse saldo.");return integer(n);});
    updates.push(credit(hero,value,-sign));
    note=hero.name+(sign===1?" depositou ":" retirou ")+fmt(value);
  }else if(action==="split"&&user.isGM){
    check(Array.isArray(req.ids)&&req.ids.length===new Set(req.ids).size,"Seleção inválida.");
    const recipients=req.ids.map(id=>game.actors.get(id));
    check(recipients.every(a=>a?.type==="Personagem"),"Confira as fichas escolhidas.");
    const {each,left}=division(next,recipients.length);
    check(nonzero(each),"Não há moedas suficientes para uma divisão igual.");
    for(const a of recipients)updates.push(credit(a,each,1));
    next=left;
    note=fmt(each)+" para cada ficha · "+recipients.map(a=>a.name).join(", ");
  }else if(action==="setup"&&user.isGM){
    const conf=config(req.name,req.access);
    patch.name=conf.name;
    if(state.access!==req.access){
      patch[flagPath+".access"]=req.access;
      patch["ownership.default"]=conf.ownership.default;
    }
    next=totals(k=>integer(req.amount?.[k]));
    note="Ajuste do mestre · "+fmt(next)+" · "+access[req.access];
  }else throw Error("Ação indisponível.");
  check(get(chest).rev===req.rev,"O baú foi atualizado. Tente novamente.");
  patch[flagPath+".coins"]=next;
  patch[flagPath+".rev"]=state.rev+1;
  patch[flagPath+".log"]=[{when:Date.now(),by:user.name,note},...state.log].slice(0,80);
  // O Foundry 14 valida as alterações da origem e do destino em um único lote.
  ops.push({documentName:"Actor",action:"update",updates});
  const results=await foundry.documents.modifyBatch(ops);
  check(results.length===ops.length&&get(chest).rev===req.rev+1,"Confira o registro do baú. A operação não foi confirmada.");
  return note;
}

