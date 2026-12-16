// Verify the exact data served to both current and legacy clients after publication.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const sha = data => createHash('sha256').update(data).digest('hex');
for (const file of ['index.json', 'withdrawals.json']) {
  const expected = sha(await readFile(new URL('../' + file, import.meta.url)));
  for (const prefix of ['waaps', 'wabs']) {
    const url = new URL('https://batestinha.github.io/' + prefix + '/' + file);
    url.searchParams.set('revision', expected);
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60000) });
      if (response.ok && sha(new Uint8Array(await response.arrayBuffer())) === expected) break;
      if (attempt === 5) throw Error('Published data differs from validated store at ' + url.pathname);
      await delay(30000);
    }
    console.log(url.pathname, expected);
  }
}
