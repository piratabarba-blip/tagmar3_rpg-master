import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const options = Object.fromEntries(process.argv.slice(2).map(arg => {
  const split = arg.indexOf('=');
  return split < 0 ? [arg.slice(2), true] : [arg.slice(2, split), arg.slice(split + 1)];
}));
const root = path.resolve(options.foundry || fileURLToPath(new URL('../../', import.meta.url)));
const source = JSON.parse(await readFile(new URL('./sources.json', import.meta.url), 'utf8'));
const zero = options.zero || process.env.TAGMAR_ZERO_REPO;
if (!zero) throw Error('Informe --zero=<checkout atualizado do repositório TAGMAR-ZERO>.');
const normalize = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const digest = text => createHash('sha256').update(text).digest('hex');
const files = (await readdir(path.join(zero, source.catalogDirectory))).filter(f => f.endsWith('.json')).sort();
const records = new Map();
for (const file of files) {
  const data = JSON.parse(await readFile(path.join(zero, source.catalogDirectory, file), 'utf8'));
  for (const list of [data.records, data.registros, data.tecnicas, data.regras].filter(Array.isArray)) {
    for (const record of list) {
      if (!record.id || !record.title) continue;
      records.set(record.id, {record, file});
    }
  }
}
if (!records.size) throw Error('Catálogo vazio. Confira o checkout da ZeroPédia.');
const categories = {
  magias: r => r.type === 'magia' || /^magias-M/.test(r.file),
  criaturas: r => r.file === 'criaturas.json',
  'tecnicas-combate': r => r.type === 'tecnica_combate',
  habilidades: r => r.type === 'habilidade'
};
const cat = options.category;
const chosen = [...records.values()].filter(({record, file}) =>
  (!cat || (categories[cat]?.({...record, file}) ?? [file.slice(0,-5),record.category,record.type].includes(cat)))
  && (!options.nome || normalize(record.title) === normalize(options.nome)));
if (!chosen.length) throw Error('Nenhum registro corresponde ao filtro informado.');
const names = new Map();
for (const {record} of chosen) names.set(normalize(record.title), []);
if (!process.env.TAGMAR_FOUNDRY_MODULES) throw Error('Defina TAGMAR_FOUNDRY_MODULES para a pasta node_modules do Foundry.');
const {ClassicLevel} = createRequire(path.resolve(process.env.TAGMAR_FOUNDRY_MODULES,'package.json'))('classic-level');
const manifest = JSON.parse(await readFile(path.join(root,'system.json'),'utf8'));
const plain = s => normalize(String(s ?? '').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&'));
for (const pack of manifest.packs) {
  const temp = await mkdtemp(path.join(tmpdir(),'zero-comparar-'));
  try {
    await cp(path.resolve(root, pack.path),temp,{recursive:true});
    const db = new ClassicLevel(temp,{valueEncoding:'json',createIfMissing:false});
    try {
      for await (const [key,doc] of db.iterator()) {
        if (!doc?.name || !/^!(items|actors|journal|journal\.pages)!/.test(key)) continue;
        const matches = names.get(normalize(doc.name));
        if (!matches) continue;
        const paragraphs = [doc.system?.efeito,doc.system?.descricao,doc.text?.content].filter(s=>typeof s==='string' && s.trim()).map(plain);
        matches.push({pack:pack.name,id:doc._id,paragraphs});
      }
    } finally { await db.close(); }
  } finally { await rm(temp,{recursive:true,force:true}); }
}
const snapshotDir = path.join(root,'.cache','tagmar-zero'), snapshot = path.join(snapshotDir,'catalogo.json');
let previous = {};
try { previous = JSON.parse(await readFile(snapshot,'utf8')); } catch (error) { if(error.code!=='ENOENT') throw error; }
const current = {}, report = [];
for(const {record,file} of chosen.sort((a,b)=>a.record.id.localeCompare(b.record.id))) {
  const content = plain(record.text || (record.blocks||[]).map(b=>b.text||'').join(' '));
  const hash = digest(JSON.stringify([record.title,record.text,record.fields,record.blocks,record.sections,record.tables]));
  current[record.id] = hash;
  const matches = names.get(normalize(record.title));
  report.push({id:record.id,nome:record.title,arquivo:file,url:source.site+'#verbete/'+encodeURIComponent(record.id),
    catalogo:previous[record.id]===hash?'sem alteração':previous[record.id]?'alterado':'sem base anterior',
    foundry:matches.map(({pack,id,paragraphs})=>({pack,id,texto:!content||!paragraphs.length?'sem texto comparável':paragraphs.includes(content)?'igual':'revisar diferenças de texto ou edição'}))});
}
const partial = Boolean(cat || options.nome || options.limit || options['indexes-only'] || options.pilot);
const removed = partial?[]:Object.keys(previous).filter(id=>!Object.hasOwn(current,id));
if(options.write){
  if(partial) throw Error('Para aceitar a base, execute --write com o catálogo completo.');
  await mkdir(snapshotDir,{recursive:true});
  const staged = snapshot + '.' + process.pid + '.tmp';
  await writeFile(staged,JSON.stringify(current));
  await rename(staged,snapshot);
}
const limit = options.limit===undefined?report.length:Number(options.limit);
if(!Number.isSafeInteger(limit)||limit<1)throw Error('Limite inválido.');
console.log(JSON.stringify({sistema:manifest.id,fonte:source.catalogRepository,registros:report.length,removidos:removed,resultados:report.slice(0,limit)},null,2));

