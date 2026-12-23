const foldSkill = name => String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const signed = value => value > 0 ? '+' + value : String(value);
const sum = entries => entries.reduce((total, entry) => total + entry.value, 0);

function generalChanges(effect, kind) {
  const prefix = 'system.tagmarFx' + (kind === 'combat' ? 'Combat' : 'Skill');
  return (effect.changes ?? []).reduce((total, change) => {
    const value = Math.max(-100, Math.min(100, Number(change.value) || 0));
    if (change.key === prefix + 'Adjustment') return total + value;
    if (change.key === prefix + 'Penalty') return total - Math.max(0, value);
    return total;
  }, 0);
}

export function penaltyTotal(actor, kind) {
  let total = 0;
  for (const effect of actor?.effects ?? []) {
    if (!effect.disabled && !effect.isSuppressed) total -= generalChanges(effect, kind);
  }
  return total;
}

function skillAdjustments(actor) {
  const general = [], groups = new Map(), names = new Map(), training = new Map();
  const add = (map, key, entry) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  };
  const manual = Number(actor.system.bonus_habil) || 0;
  if (manual) general.push({source:'Ajuste geral da ficha', value:manual});
  for (const [group, raw] of Object.entries(actor.flags?.world?.tagmarSkillGroups ?? {})) {
    const value = Math.trunc(Number(raw) || 0);
    if (value) add(groups, group, {source:'Ajuste manual do grupo', value});
  }
  for (const item of actor.items ?? []) {
    const data = item.system;
    if (item.type !== 'Efeito' || !data.ativo || data.atributo !== 'Habilidades') continue;
    if (!['+', '-'].includes(data.tipo)) continue;
    const amount = Math.abs(Math.trunc(Number(data.valor)));
    if (!Number.isFinite(amount) || !amount) continue;
    const entry = {source:item.name, value:data.tipo === '-' ? -amount : amount};
    const settings = item.flags?.world ?? {};
    switch (settings.skillEffectScope ?? 'all') {
      case 'all': general.push(entry); break;
      case 'group':
        if (settings.skillEffectGroup) add(groups, foldSkill(settings.skillEffectGroup), entry);
        break;
      case 'skills':
        if (Array.isArray(settings.skillEffectNames))
          for (const key of new Set(settings.skillEffectNames.map(foldSkill))) add(names, key, entry);
        break;
    }
  }
  for (const effect of actor.effects ?? []) {
    if (effect.disabled || effect.isSuppressed) continue;
    const source = effect.name, adjustment = generalChanges(effect, 'skill');
    if (adjustment) general.push({source, value:adjustment});
    const timer = effect.flags?.['tagmar-token-fx']?.spellTimer;
    if (!timer?.bonuses?.length || timer.expired || timer.endedByRM) continue;
    const rm = timer.recurringRM;
    if (rm?.immune || rm?.savedThisTurn || rm?.outside) continue;
    if (Number.isFinite(timer.endsAt)) {
      const now = timer.clock === 'world' ? game.time.worldTime : game.modules.get('tagmar-calendario')?.api?.getAbsoluteSeconds?.();
      if (Number.isFinite(now) && now >= timer.endsAt) continue;
    }
    for (const row of timer.bonuses) {
      const value = Math.trunc(Number(row.value) || 0);
      if (!value) continue;
      if (row.attribute?.startsWith('GROUP:')) add(groups, row.attribute.slice(6), {source,value});
      if (row.attribute === 'SKILL_TRAIN') training.set(foldSkill(row.name), source);
      if (row.attribute === 'SKILL_NAME') add(names, foldSkill(row.name), {source,value});
    }
  }
  return {general, groups, names, training};
}

function specificEntries(skill, adjustments) {
  return [...(adjustments.groups.get(foldSkill(skill.system.tipo)) ?? []),
    ...(adjustments.names.get(foldSkill(skill.name)) ?? [])];
}

export function targetedSkillBonus(actor, skill) {
  if (!actor || skill?.type !== 'Habilidade') return 0;
  return sum(specificEntries(skill, skillAdjustments(actor)));
}

function fxApi() {
  const fx = game.modules.get('tagmar-token-fx');
  return fx?.active ? fx.api : null;
}

function describe(entries) {
  return entries.map(entry => signed(entry.value) + ' ' + entry.source).join('\n');
}

export function skillTest(skill, adjustments = skillAdjustments(skill.actor), original = skill, situational = 0, temporaryTraining = 0) {
  const training = fxApi()?.providentialTraining?.(skill) ?? {trained:false, bonus:0};
  const grantedBy = adjustments.training.get(foldSkill(skill.name));
  const learned = Number(skill.system.nivel) || 0;
  const manual = Number(skill.system.bonus) || 0;
  const penalty = Number(skill.system.penalidade) || 0;
  const named = adjustments.names.get(foldSkill(skill.name)) ?? [];
  const entries = [...adjustments.general, ...specificEntries(skill, adjustments)];
  const arrows=fxApi()?.rangedTechniques?.movementPenalty?.(skill);
  if(arrows)entries.push({source:'Disparo Certeiro',value:-arrows});
  let base;
  if (learned > 0) {
    base = Number(skill.system.total) + Math.max(0, temporaryTraining - learned);
  } else {
    const trainedLevel = Math.max(temporaryTraining, training.trained || grantedBy ? 1 : 0);
    if (!trainedLevel && manual + penalty + sum(named) <= 0)
      return {column:-7, untrained:true, hint:'Sem treino · coluna −7'};
    base = trainedLevel + (Number(skill.actor.system.atributos?.[skill.system.ajuste?.atributo]) || 0);
    if (manual) entries.push({source:'Ajuste manual da habilidade', value:manual});
    if (penalty) entries.push({source:'Penalidade da habilidade', value:penalty});
  }
  if (training.bonus) entries.push({source:'Outros ajustes da rolagem', value:training.bonus});
  const value = base + sum(entries) + situational, column = Math.max(-7, value);
  const shownBase = original !== skill && original.system.nivel > 0 ? Number(original.system.total) : base;
  const included = [];
  if (original.system.nivel > 0) {
    for (const [field, label] of [['bonus','bônus'], ['penalidade','penalidade']]) {
      const amount = Number(original.system[field]) || 0;
      if (amount) included.push(signed(amount) + ' ' + label + ' da habilidade');
    }
  }
  const baseLine = 'Base ' + shownBase + (included.length ? ' (inclui ' + included.join(', ') + ')' : '');
  const hint = [grantedBy && !(skill.system.nivel > 0) ? 'Nível 1 temporário · ' + grantedBy : '', baseLine, base !== shownBase ? signed(base - shownBase) + ' Ajuste de influência' : '',
    describe(entries), value < -7 ? 'Coluna mínima −7' : '', 'Coluna da rolagem ' + column].filter(Boolean).join('\n');
  return {column, hint};
}

function bindAdjustmentInput(box, total, manual, save) {
  box.addEventListener('focus', () => {
    box.value = String(manual);
    box.select();
  });
  // The actor sheet submits named fields on change. This field saves its own flag.
  box.addEventListener('change', event => event.stopPropagation());
  box.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') box.value = String(manual);
    box.blur();
  });
  box.addEventListener('blur', async () => {
    const text = box.value.trim();
    const next = Number(text);
    box.value = signed(total);
    if (!/^[+-]?\d*$/.test(text) || !Number.isSafeInteger(next)) {
      ui.notifications.warn('Digite um número inteiro para o ajuste.');
      return;
    }
    if (next === manual) return;
    try {
      await save(next);
    } catch (error) {
      ui.notifications.error(error.message);
    }
  });
}

const shortSkillNames = new Map([
  ['destravar fechaduras', 'Des. Fechadura'],
  ['manusear armadilhas', 'Man. Armadilha'],
  ['extrair informacao', 'Ex. Informação']
]);

export function renderSkillTotals(actor, root, editable) {
  const boxes = root.querySelectorAll('[data-skill-group]');
  if (!boxes.length) return;
  const adjustments = skillAdjustments(actor);
  for (const box of boxes) {
    const group = box.dataset.skillGroup, label = box.dataset.label;
    const entries = adjustments.groups.get(group) ?? [];
    const total = sum(entries);
    const manual = Number(actor.flags?.world?.tagmarSkillGroups?.[group]) || 0;
    box.value = signed(total);
    box.title = ['Bônus/Penalidade · ' + label, describe(entries) || 'Ajuste do grupo 0',
      editable ? 'Clique para editar o ajuste manual (' + signed(manual) + ').' : ''].filter(Boolean).join('\n');
    box.setAttribute('aria-label', label + ' · Bônus/Penalidade do grupo');
    box.disabled = !editable;
    if (editable) bindAdjustmentInput(box, total, manual, next => actor.setFlag('world', 'tagmarSkillGroups.' + group, next));
  }
  for (const cell of root.querySelectorAll('[data-skill-total]')) {
    const skill = actor.items.get(cell.closest('[data-item-id]').dataset.itemId);
    if (!skill) continue;
    const row = cell.closest('tr');
    const box = row.querySelector('[data-skill-bonus]');
    if (box) {
      const manual = Number(skill.system.bonus) || 0;
      const entries = adjustments.names.get(foldSkill(skill.name)) ?? [];
      const penalty = Number(skill.system.penalidade) || 0;
      const total = manual + penalty + sum(entries);
      box.value = signed(total);
      box.title = [skill.name, 'Ajuste manual: ' + signed(manual),
        penalty ? 'Penalidade da habilidade: ' + signed(penalty) : '', describe(entries), adjustments.training.get(foldSkill(skill.name)) && !Number(skill.system.nivel) ? 'Nível 1 temporário · ' + adjustments.training.get(foldSkill(skill.name)) : ''].filter(Boolean).join('\n');
      box.setAttribute('aria-label', box.title);
      box.disabled = !editable;
      if (editable) bindAdjustmentInput(box, total, manual, next => skill.update({'system.bonus': next}));
      const name = row.querySelector('a.rollable');
      const shortName = shortSkillNames.get(foldSkill(skill.name));
      if (shortName && name) {
        name.title = 'Rolar ' + skill.name;
        name.textContent = shortName;
      }
    }

    const effective = fxApi()?.influenceSkillForRoll?.(skill) ?? skill;
    const {column, hint, untrained} = skillTest(effective, adjustments, skill);
    if (untrained && cell.querySelector('.fa-ban')) {cell.title='Esta habilidade exige treino.';continue;}
    cell.textContent = String(column);
    cell.title = hint;
  }
}
