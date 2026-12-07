// A comparação é informativa. Os geradores históricos conservam seus snapshots locais.
process.argv.push('--category=tecnicas-combate');
await import('./sync.mjs');
