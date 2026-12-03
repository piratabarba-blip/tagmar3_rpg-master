// Um Fócus Mágico ligado repõe um ponto por hora de jogo enquanto tiver saldo a recuperar.
const hour = 3600;
const flag = 'focusRecoverySince';
const calendarOffset = 'tagmar-calendario.epochOffset';
const flagPath = () => 'flags.' + game.system.id + '.' + flag;
const eligible = actor => ['NPC', 'Personagem'].includes(actor.type);

function now() {
    const world = game.time.worldTime;
    // O deslocamento também é persistido se o calendário for desativado depois.
    const offset = game.settings.settings.has(calendarOffset)
        ? game.settings.get('tagmar-calendario', 'epochOffset')
        : game.settings.storage.get('world')?.find(s => s.key === calendarOffset)?.value;
    return world + (Number(offset) || 0) * 86400;
}

function partial(focus) {
    return focus && Number(focus.max) > 0 && Number(focus.value) < Number(focus.max);
}

Hooks.on('preCreateActor', actor => {
    if (eligible(actor) && partial(actor.system.focus)) actor.updateSource({[flagPath()]: now()});
});

Hooks.on('preUpdateActor', (actor, changes, options) => {
    if (!eligible(actor) || options.tagmarFocusRecovery) return;
    const change = foundry.utils.expandObject(changes).system?.focus;
    if (!change || !('value' in change || 'max' in change)) return;
    const current = actor.system.focus;
    const after = {max: change.max ?? current.max, value: change.value ?? current.value};
    const since = actor.getFlag(game.system.id, flag);
    // Gastar de novo durante a mesma hora preserva os minutos já decorridos.
    if (partial(after) && (!partial(current) || !Number.isFinite(since))) {
        foundry.utils.setProperty(changes, flagPath(), now());
    } else if (!partial(after) && Number.isFinite(since)) {
        foundry.utils.setProperty(changes, flagPath(), null);
    }
});

async function recover(actor, time) {
    const focus = actor.system.focus;
    if (!partial(focus)) return;
    const since = actor.getFlag(game.system.id, flag);
    if (!Number.isFinite(since)) {
        await actor.update({[flagPath()]: time}, {tagmarFocusRecovery: true});
        return;
    }
    const points = Math.floor((time - since) / hour);
    if (points < 1) return;
    const value = Math.min(Number(focus.max), Number(focus.value) + points);
    await actor.update({
        'system.focus.value': value,
        [flagPath()]: value < focus.max ? since + points * hour : null
    }, {tagmarFocusRecovery: true});
}

async function sync() {
    if (!game.users.activeGM?.isSelf) return;
    const actors = [...game.actors];
    for (const scene of game.scenes) {
        for (const token of scene.tokens) {
            // Sem saldo próprio, o token acompanha o valor do ator-base.
            if (!token.actorLink && token.delta?._source.system?.focus && token.actor) actors.push(token.actor);
        }
    }
    const time = now();
    for (const actor of actors.filter(eligible)) {
        try { await recover(actor, time); }
        catch (error) { console.error('Tagmar | Recuperação de Focus', actor.uuid, error); }
    }
}

let pending;
let queue = Promise.resolve();
function schedule() {
    clearTimeout(pending);
    pending = setTimeout(() => { queue = queue.catch(console.error).then(sync); }, 120);
}

Hooks.once('ready', schedule);
Hooks.on('userConnected', schedule);
Hooks.on('updateWorldTime', schedule);
for (const event of ['createSetting', 'updateSetting', 'deleteSetting']) {
    Hooks.on(event, setting => { if (setting.key === calendarOffset) schedule(); });
}
