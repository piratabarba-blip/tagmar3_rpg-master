const colors = ['verde','branco','amarelo','laranja','vermelho','azul','roxo','cinza'];
const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase();
const escape = text => foundry.utils.escapeHTML(String(text));

export const sheetWeapon = item => item.type === 'Combate' && item.system.tipo !== 'MAG' && !item.flags?.tagmarSync?.healingMode && !item.flags?.tagmarSync?.healTarget;

export function weaponScope(effect) {
  return effect.flags.world?.weaponEffectScope ?? (effect.system.atributo === 'Disparos' ? 'legacy' : 'all');
}

function matchesWeapon(effect, item) {
  if (!sheetWeapon(item)) return false;
  const flags = effect.flags.world ?? {};
  switch (weaponScope(effect)) {
    case 'all': return true;
    case 'group': return !!flags.weaponEffectGroup && flags.weaponEffectGroup === item.system.tipo;
    case 'weapon': return flags.weaponEffectId === item.id;
    case 'legacy': return rangedWeapon(item) && (!flags.shotWeapon || flags.shotWeapon === item.name);
    default: return false;
  }
}

export function adjustmentsFor(item, shot = 0) {
  const entries = [];
  const skill = item.type === 'Habilidade';
  for (const effect of item.actor.items) {
    const s = effect.system, f = effect.flags.world ?? {};
    if (effect.type !== 'Efeito' || !s.ativo || (skill ? s.atributo !== 'Habilidades' : !['Armas','Disparos'].includes(s.atributo))) continue;
    if (skill && f.skillEffectScope === 'group' && fold(f.skillEffectGroup) !== fold(item.system.tipo)) continue;
    if (skill && f.skillEffectScope === 'skills' && !f.skillEffectNames?.some(n => fold(n) === fold(item.name))) continue;
    if (!skill && !matchesWeapon(effect, item)) continue;
    if (!skill && f.rollWhen === 'second' && shot !== 2) continue;
    const degree = ['easier','harder'].includes(s.tipo);
    if (!degree && !['+','-'].includes(s.tipo)) continue;
    const value = Math.abs(Math.trunc(Number(s.valor))) * (['-','harder'].includes(s.tipo) ? -1 : 1);
    if (Number.isFinite(value) && value) entries.push({name:effect.name,degree,value,once:f.rollWhen === 'next' ? effect : null});
  }
  if (skill) for (const effect of item.actor.effects) {
    const t = effect.flags['tagmar-token-fx']?.spellTimer, rule = t?.skillDifficulty;
    if (!rule || effect.disabled || effect.isSuppressed || t.expired || t.endedByRM) continue;
    let fixedColumn, prompt=rule.optional;
    if (rule.night) {
      const f=rule.night;
      const senses=['usar os sentidos','usar sentidos'].includes(fold(item.name)), sensitivity=fold(item.name)==='sensitividade';
      if(senses||sensitivity){
        if(sensitivity&&!f.sensitivity)continue;
        if(!(item.system.nivel>0))fixedColumn=f.noTraining;
        else if(senses?f.senseZero:f.sensitivityZero)fixedColumn=senses?f.senseColumn:f.sensitivityColumn;
        else continue;
      }else if(f.minorSkills){
        fixedColumn=f.minorColumn;
        prompt='Usar Vigília durante o sono? Dificuldade até '+f.minorTask+'.';
      }else continue;
    }else if (rule.vigil) {
      const senses=['usar os sentidos','usar sentidos'].includes(fold(item.name)), sensitivity=fold(item.name)==='sensitividade';
      if (senses && rule.vigil===1 || sensitivity && rule.vigil===3) fixedColumn=item.system.nivel>0?0:-7;
      else if (rule.vigil===9 && !senses && !sensitivity) fixedColumn=0;
      else continue;
    }
    if (rule.groups && !rule.groups.includes(fold(item.system.tipo))) continue;
    if ((rule.animalLevel || rule.animalRestricted) && !Number(item.system.nivel) && item.system.nao_rolar_sem_nivel) continue;
    if (rule.attribute && item.system.ajuste?.atributo !== rule.attribute) continue;
    if (rule.trained && !(item.system.nivel > 0)) continue;
    if (!rule.all && !(rule.names ?? [rule.name]).some(name=>fold(name) === fold(item.name))) continue;
    if (t.recurringRM?.immune || t.recurringRM?.savedThisTurn || t.recurringRM?.outside) continue;
    if (rule.limited && t.remainingUses === 0) continue;
    const now = t.clock === 'world' ? game.time.worldTime : game.modules.get('tagmar-calendario')?.api?.getAbsoluteSeconds?.();
    if (Number.isFinite(t.endsAt) && Number.isFinite(now) && now >= t.endsAt) continue;
    entries.push({name:effect.name,degree:!rule.column,rollColumn:!!rule.column,minimumColor:rule.minimumColor,impossibleFrom:rule.singleImpossible && t.impossibleUsed ? 8 : rule.impossibleFrom,singleImpossible:rule.singleImpossible,animalLevel:rule.animalLevel,animalDegrees:rule.animalDegrees,minimums:rule.minimums,otherwise:rule.otherwise,fixedColumn,value:rule.groupValues?.[fold(item.system.tipo)] ?? rule.values?.[fold(item.name)] ?? rule.value ?? 0,note:rule.note,optional:!rule.night&&rule.vigil===9 ? "Você está dormindo e a tarefa é Rotineira ou mais fácil?" : prompt,exclusive:rule.exclusive,limited:rule.limited ? effect : null});
  }
  const targets = skill ? Array.from(game.user?.targets ?? []) : [];
  if (targets.length === 1) {
    const target = targets[0].actor;
    for (const effect of target?.effects ?? []) {
      const timer = effect.flags?.['tagmar-token-fx']?.spellTimer;
      const rule = timer?.opposedSkill;
      if (!rule || (!rule.observers && rule.sourceActor !== item.actor.uuid) || effect.disabled || effect.isSuppressed || timer.expired || timer.endedByRM) continue;
      const now = timer.clock === 'world' ? game.time.worldTime : game.modules.get('tagmar-calendario')?.api?.getAbsoluteSeconds?.();
      if (Number.isFinite(timer.endsAt) && Number.isFinite(now) && now >= timer.endsAt) continue;
      if (rule.confidenceSkill) {
        if (fold(item.name) === fold(rule.confidenceSkill)) entries.push({name:effect.name,degree:true,value:rule.value});
        continue;
      }
      if (rule.observers) {
        if (target.uuid !== item.actor.uuid && ['usar os sentidos','usar sentidos','percepção'].map(fold).includes(fold(item.name))) entries.push({name:effect.name,degree:true,value:rule.value,optional:'Você está tentando perceber esse alvo em furtividade?'});
        continue;
      }
      const leadership = rule.empathy && fold(item.name) === 'lideranca';
      if (rule.empathy && !leadership && !['empatia','persuasao','negociacao'].includes(fold(item.name))) continue;
      entries.push({name:effect.name, degree:rule.empathy && !leadership, rollColumn:!rule.empathy || leadership,
        blocked:leadership && rule.value < 0, value:leadership ? 5 * rule.value : rule.value});
    }
  }
  return entries;
}
export async function skillRollEntries(item) {
  const accepted=[];
  for (const entry of adjustmentsFor(item)) {
    if (entry.optional && !await foundry.applications.api.DialogV2.confirm({window:{title:entry.name},content:'<p>'+escape(entry.optional)+'</p>'})) {
      if (entry.otherwise) accepted.push({...entry,value:entry.otherwise});
      continue;
    }
    if (entry.minimums) {
      accepted.push({...entry,training:entry.minimums[fold(item.system.tipo)]??0});
      if (entry.animalDegrees) accepted.push({name:entry.name,degree:true,value:entry.animalDegrees});
    } else if (entry.animalLevel) {
      const group=fold(item.system.tipo);
      const training=entry.animalLevel>=7 ? 5 : entry.animalLevel>=5 && group!=='geral' ? 3 : entry.animalLevel>=3 && group==='manobra' ? 1 : 0;
      accepted.push({...entry,training});
      if (entry.animalLevel===9) accepted.push({name:entry.name,degree:true,value:1});
    } else accepted.push(entry);
  }
  if (accepted.some(e=>e.exclusive)) {
    const best=accepted.filter(e=>e.degree && e.value>0).sort((a,b)=>b.value-a.value)[0];
    return accepted.filter(e=>!e.degree || e.value<0 || e===best);
  }
  return accepted;
}
export function shiftColor(color, delta, attack=false) {
  const index = colors.indexOf(color);
  if (!delta || index < 0 || color === 'verde') return color;
  return colors[Math.max(attack ? 1 : 0,Math.min(attack && index < 7 ? 6 : 7,index + delta))];
}
export function skillColor(raw, entries) {
  const adjusted=adjustedSkillColor(raw,entries);
  const minimum=Math.max(0,...entries.map(entry=>Number.isInteger(entry.minimumColor)?entry.minimumColor:0));
  const index=colors.indexOf(adjusted);
  return index>=0&&minimum>index&&minimum<colors.length?colors[minimum]:adjusted;
}
function adjustedSkillColor(raw, entries) {
  const normal = entries.filter(e=>e.impossibleFrom == null);
  const restricted = entries.filter(e=>e.impossibleFrom != null);
  const base = shiftColor(raw,totalOf(normal,true));
  const final = shiftColor(base,totalOf(restricted,true));
  if (final !== 'cinza' || base === 'cinza') return final;
  const eligible=restricted.find(e=>colors.indexOf(base)>=e.impossibleFrom);
  if (!eligible) return 'roxo';
  if (eligible.singleImpossible) eligible.usedImpossible=true;
  return final;
}

export const totalOf = (entries, degree) => entries.filter(e=>e.degree===degree).reduce((n,e)=>n+e.value,0);
export function rollNote(entries,raw,adjusted,shot=0) {
  if (!entries.length && !shot) return '';
  const parts = entries.map(e=>escape(e.name)+' · '+(e.value>0?'+':'')+e.value+' '+(e.degree==='damage'?'nível(is) de dano':e.degree?'nível(is) no resultado':'coluna(s)')+(e.note?' · '+escape(e.note):''));
  if (shot) parts.unshift(shot+'º disparo');
  if (raw !== adjusted) parts.push(escape(raw)+' → '+escape(adjusted));
  return '<p class="mediaeval">'+parts.join(' · ')+'</p>';
}
export async function finishRoll(entries) {
  const once = entries.filter(e=>e.once).map(e=>({_id:e.once.id,'system.ativo':false}));
  for (const {limited,usedImpossible} of entries) {
    if (!limited) continue;
    if (usedImpossible) await limited.update({'flags.tagmar-token-fx.spellTimer.impossibleUsed':true});
    const timer = limited.getFlag('tagmar-token-fx','spellTimer');
    if (timer.remainingUses === 1 && !timer.usesKeepEffect) await limited.delete();
    else if (timer.remainingUses > 0) await limited.update({'flags.tagmar-token-fx.spellTimer.remainingUses':timer.remainingUses-1});
  }
  if (once.length) await entries.find(e=>e.once).once.actor.updateEmbeddedDocuments('Item',once);
}
export const rangedWeapon = i => i.type === 'Combate' && (/^(arco|besta)\b/.test(fold(i.name)) || /^Pm[AL]$/.test(i.system.tipo));
const rollingPair=new WeakSet();
export async function rapidShots(technique,shots,extra) {
  const actor=technique.actor;
  if(!actor||rollingPair.has(actor))return;
  rollingPair.add(actor);
  try{return await choosePair(technique,shots,extra)}
  finally{rollingPair.delete(actor)}
}
async function choosePair(technique,shots,extra) {
  const weapons = technique.actor.items.filter(item=>sheetWeapon(item)&&(rangedWeapon(item)||shots?.ranged(item)));
  if (!weapons.length) return ui.notifications.warn('Adicione a arma de disparo à ficha.');
  const id = await foundry.applications.api.DialogV2.wait({
    window:{title:technique.name},content:(shots?.summary(technique,extra)??'')+'<label>Arma<select name="weapon">'+weapons.map(w=>'<option value="'+escape(w.id)+'">'+escape(w.name)+'</option>').join('')+'</select></label>',
    buttons:[{action:'shoot',label:'Rolar os dois disparos',callback:(_e,b)=>b.form.elements.weapon.value},{action:'cancel',label:'Cancelar',callback:()=>null}],rejectClose:false});
  if (!id) return;
  const weapon = technique.actor.items.get(id);
  if (!weapon) return;
  if (Number(weapon.system.municao) === 1) return ui.notifications.warn('São necessárias duas munições para os dois disparos.');
  if (weapon.flags?.['tagmar-token-fx']?.conjuredWeapon || weapon.flags?.tagmarSync?.healingMode) return ui.notifications.warn('Escolha uma arma de disparo comum.');
  const [first,second]=shots?.pair(technique)??[[],[{name:technique.name,degree:true,value:-2}]];
  const tracked=Number(weapon.system.municao)>0;
  if (!await weapon.rollCombate(1,first)) return;
  const color=await weapon.rollCombate(2,second);
  if(typeof color==='string')await shots?.offerThird?.(weapon,color,tracked,extra);
}
