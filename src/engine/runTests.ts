import { runAllLedgerSelfTests } from './selfTests';

async function main() {
  console.log('Running Micro Finance Ledger — Calculation & Backup Security Test Suite...\n');
  const results = await runAllLedgerSelfTests({ fullIterations: false });
  let passed = 0;
  for (const r of results) {
    const tag = r.passed ? 'PASS' : 'FAIL';
    console.log(`[${tag}] (${r.category}) ${r.name} — ${r.detail} (${r.durationMs}ms)`);
    if (r.passed) passed++;
  }
  console.log(`\nSummary: ${passed}/${results.length} tests passed.`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

main();
