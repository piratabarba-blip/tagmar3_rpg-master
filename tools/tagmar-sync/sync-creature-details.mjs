// A comparação é informativa. Os geradores históricos conservam seus snapshots locais.
process.argv.push('--category=criaturas');
await import('./sync.mjs');
