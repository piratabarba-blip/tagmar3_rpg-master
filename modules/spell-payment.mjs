const labels = {focus: 'Focus primeiro', karma: 'Karma primeiro', manual: 'Desconto manual'};
const balance = value => Math.max(0, Math.trunc(Number(value) || 0));

export function paymentMode(actor, choice) {
    const mode = choice ?? actor.getFlag(game.system.id, 'spellPayment');
    return Object.hasOwn(labels, mode) ? mode : 'manual';
}

export async function rememberPayment(actor, mode) {
    if (mode && paymentMode(actor) !== mode) await actor.setFlag(game.system.id, 'spellPayment', paymentMode(actor, mode));
}

export function personalPools(actor) {
    const path = actor.type === 'NPC' ? 'system.karma_npc.value' : 'system.karma.value';
    const karma = balance(foundry.utils.getProperty(actor, path));
    const focus = balance(actor.system.focus?.value);
    return {path, karma, focus, available: karma + focus};
}

export function paymentPlan(actor, amount, choice) {
    const {path, karma, focus, available} = personalPools(actor);
    const mode = paymentMode(actor, choice);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > available) throw Error('Saldo de Karma e Focus insuficiente.');
    if (mode === 'manual') return {changes: {}, before: {}, description: amount + ' para descontar na ficha'};
    const fromFocus = mode === 'focus' ? Math.min(amount, focus) : Math.max(0, amount - karma);
    const fromKarma = amount - fromFocus;
    const changes = {}, before = {}, parts = [];
    if (fromKarma) { changes[path] = karma - fromKarma; before[path] = karma; parts.push(fromKarma + ' de Karma'); }
    if (fromFocus) { changes['system.focus.value'] = focus - fromFocus; before['system.focus.value'] = focus; parts.push(fromFocus + ' de Focus'); }
    return {changes, before, description: parts.join(' + ') || '0'};
}

function selectPayment(actor) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.style.cssText = 'display:inline-flex;flex-flow:row nowrap;align-items:center;gap:6px;white-space:nowrap;width:max-content';
    select.style.width = 'auto';
    select.dataset.spellPayment = '';
    for (const [value, text] of Object.entries(labels)) select.add(new Option(text, value));
    select.value = paymentMode(actor);
    label.append('Pagar com', select);
    return label;
}

export function castPaymentControl(item, input, after) {
    const label = selectPayment(item.actor), select = label.querySelector('select');
    const output = document.createElement('output');
    output.dataset.paymentPreview = '';
    output.setAttribute('aria-live', 'polite');
    after.after(label, output);
    const refresh = () => {
        const amount = input.valueAsNumber;
        const total = personalPools(item.actor).available;
        output.textContent = '';
        if (!Number.isSafeInteger(amount) || amount < 1 || input.disabled) return;
        if (amount > total) {
            output.textContent = 'Saldo pessoal: ' + total + ' · confira as reservas da magia';
            return;
        }
        output.textContent = (select.value === 'manual' ? '' : 'Desconto: ') + paymentPlan(item.actor, amount, select.value).description;
    };
    select.addEventListener('change', refresh);
    input.addEventListener('input', refresh);
    input.closest('form')?.addEventListener('change', () => queueMicrotask(refresh));
    refresh();
    queueMicrotask(refresh);
    return {select, refresh};
}

Hooks.on('renderActorSheet', (sheet, html) => {
    const actor = sheet.actor;
    if (!actor || !['Personagem', 'NPC'].includes(actor.type)) return;
    const root = html[0] ?? html, row = root.querySelector('[name="system.focus.value"]')?.closest('tr');
    if (!row || row.parentElement.querySelector('[data-spell-payment]')) return;
    const next = document.createElement('tr');
    const cell = next.insertCell();
    cell.colSpan = row.cells.length;
    cell.style.textAlign = 'right';
    const label = selectPayment(actor), select = label.querySelector('select');
    select.disabled = !sheet.isEditable || !actor.isOwner;
    select.addEventListener('change', async event => {
        event.stopPropagation();
        try { await rememberPayment(actor, select.value); }
        catch (error) { select.value = paymentMode(actor); ui.notifications.error(error.message); }
    });
    cell.append(label); row.after(next);
});
