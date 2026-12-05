import {personalPools, paymentMode, paymentPlan} from './spell-payment.mjs';
export {personalPools, paymentMode, paymentPlan, castPaymentControl, rememberPayment} from './spell-payment.mjs';

// Lê cabeçalhos de efeito da descrição para também oferecer o seletor sem FX.
export function spellEffectLevels(item) {
    if (item.type !== "Magia") return [];
    const name = String(item.name ?? "").trim().replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");
    if (!name) return [];
    const aliases = {
        "canção do ânimo": "Canção de Animo",
        "curas heroicas": "Curas Heróicas",
        "detectar ou ocultar riqueza": "Detectar/Ocultar Riqueza",
        "égide": "Aegis",
        "elemental da terra": "Elemental, da Terra",
        "enxame de pragas": "Exame de Pragas",
        "fito-manipulação": "Fito Manipulação",
        "fitogênese": "Filogênese",
        "forma fluida": "Corpo Fluido",
        "força da montanha": "Força de Montanha",
        "fúria de sangue": "Fúria do Sangue",
        "furor vigoroso": "Sangue Fervente",
        "imbuir elemento": "Aura Titânica",
        "invocar espiritos": "Invocar Espíritos",
        "licantropia lupina": "Licantropia",
        "marca de guerra": "Marca Heroica",
        "nutrição natural": "Nutrição",
        "pactos": "Pacto",
        "poção da restauração": "Poção de Restauração",
        "poção do duplo": "Poção da transformação",
        "poção do vigor": "Poçãodo Vigor",
        "reanimar os mortos": "Reanimar",
        "resistência elemental": "Resistência Elemental\\.",
        "transformação (fusão com mutação)": "Transformação",
        "bênção selvagem": "Benção Selvagem",
        "comando de paz": "Comando d[ea] Paz",
        "atravessar objetos": "Intangibilidade",
        "espelho de água": "Espelho d[’']água",
        "evocar habilidade": "Convocação dos Antepassados",
        "sombras (pe)": "Sombras",
        "elo sombrio": "Elo Animal",
        "submissão à natureza": "Submissão a Natureza",
        "conjurar objetos": "Conjuração",
        "genocídio": "Genocidio",
        "honra": "Honta",
        "modificar espírito": "Mofificar Espírito"
    };
    const normalizedName = String(item.name).trim().normalize("NFC").toLocaleLowerCase("pt-BR");
    const alternate = aliases[normalizedName];
    const headingName = alternate ? "(?:" + name + "|" + alternate + ")" : name;
    const joinedLevel = ["fitogênese","movimento ardiloso","movimento selvagem"].includes(normalizedName);
    const prefix = "^" + headingName + (joinedLevel ? "\\s*" : "\\s+") + "(\\d{1,3})";
    const marker = new RegExp(prefix + "(?:\\b|$)", "iu");
    const text = new DOMParser().parseFromString(item.system.efeito ?? "", "text/html");
    const levels = new Set();
    const headings = [...text.querySelectorAll("b, strong, li, p, h2, h3, h4, h5, h6")].map(heading => heading.textContent);
    for (const heading of headings) {
        const match = heading.normalize("NFC").trim().replace(/^[•●▪]\s*/, "").match(marker);
        const level = Number(match?.[1]);
        if (Number.isInteger(level) && level > 0) levels.add(level);
    }
    // Alguns compêndios registram os níveis em linhas separadas por <br>.
    text.querySelectorAll("script, style").forEach(element => element.remove());
    text.querySelectorAll("br").forEach(element => element.replaceWith("\n"));
    const plainHeading = new RegExp(prefix + "(?=\\s*[:–—-])", "iu");
    const lines = text.body.textContent.split("\n");
    for (const line of lines) {
        const match = line.normalize("NFC").trim().replace(/^[•●▪]\s*/, "").match(plainHeading);
        const level = Number(match?.[1]);
        if (Number.isInteger(level) && level > 0) levels.add(level);
    }
    const rangeHeading = new RegExp(prefix + "\\s+a\\s+(\\d{1,3})(?=\\s*[:–—-])", "iu");
    for (const entry of [...headings, ...lines]) {
        const match = entry.normalize("NFC").trim().replace(/^[•●▪]\s*/, "").match(rangeHeading);
        if (!match) continue;
        const first = Number(match[1]), last = Number(match[2]);
        if (first < 1 || last < first || last - first > 100) continue;
        for (let level = first; level <= last; level++) levels.add(level);
    }
    return [...levels].sort((left, right) => left - right);
}

export function availableSpellEffects(item) {
    const fx = game.modules.get("tagmar-token-fx");
    const levels = fx?.active ? fx.api?.getSpellEffectLevels?.(item) : null;
    return levels ?? spellEffectLevels(item).filter(level => level <= Number(item.system.nivel));
}

export function spellKarmaLimits(item) {
    const actor = item.actor;
    const {path, available} = personalPools(actor);
    const stage = Math.max(0, Math.trunc(Number(actor.system.estagio) || 0));
    const spellLimit = Math.max(0, Number(item.system.nivel) || 0);
    const max = actor.type === "NPC" ? Math.min(available, spellLimit) : Math.min(stage, available, spellLimit);
    return {path, available, stage, paymentMode: paymentMode(actor), max};
}

export function spellAttackForce(item, spent) {
    const aura = Number(item.actor.system.atributos?.AUR) || 0;
    return Number(spent) + aura;
}

export function spellCastCost(item, level, spent) {
    if (!item.actor || !availableSpellEffects(item).includes(level))
        throw Error("Este efeito não está disponível para este personagem.");
    const limits = spellKarmaLimits(item);
    if (!Number.isInteger(spent) || spent < level || spent > limits.max)
        throw Error(`O Karma deve cobrir o efeito e respeitar o limite de ${limits.max} (Estágio ${limits.stage}, saldo ${limits.available}).`);
    return {...limits, force: spellAttackForce(item, spent), spent};
}

const pendingChatCasts = new Map();
export function spendKarmaForChat(item, level, spent, send, mode = paymentMode(item.actor)) {
    const actor = item.actor;
    const previous = pendingChatCasts.get(actor.uuid) ?? Promise.resolve();
    const cast = previous.catch(() => {}).then(async () => {
        const cost = spellCastCost(item, level, spent);
        const plan = paymentPlan(actor, spent, mode);
        cost.paymentMode = mode;
        cost.paymentDescription = plan.description;
        if (Object.keys(plan.changes).length) await actor.update(plan.changes);
        try {
            return await send(cost);
        } catch (error) {
            const rollback = Object.fromEntries(Object.entries(plan.before).filter(([key]) => foundry.utils.getProperty(actor, key) === plan.changes[key]));
            if (Object.keys(rollback).length) await actor.update(rollback);
            throw error;
        }
    });
    pendingChatCasts.set(actor.uuid, cast);
    return cast.finally(() => { if (pendingChatCasts.get(actor.uuid) === cast) pendingChatCasts.delete(actor.uuid); });
}
