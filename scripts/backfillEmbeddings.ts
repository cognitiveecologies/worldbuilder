import { openDb } from '../server/db.ts';
import * as store from '../server/store.ts';
import { embedAndStoreNode } from '../server/lib/nodeEmbeddings.ts';

/**
 * Embeds every node that doesn't have an embedding yet — for nodes created
 * before Phase 5 landed (background embedding only fires on save going
 * forward) or after a `data/models/` wipe. Safe to re-run: already-embedded
 * nodes are skipped, not re-embedded.
 */

openDb();

const nodes = store.listNodes({ limit: 100000, includeArchived: true });
const pending = nodes.filter((n) => !store.hasEmbedding(n.id));

if (pending.length === 0) {
  console.log('Every node already has an embedding.');
  process.exit(0);
}

console.log(`Embedding ${pending.length} of ${nodes.length} nodes (first run downloads the model, ~130MB)…`);

let done = 0;
for (const node of pending) {
  await embedAndStoreNode(node);
  done += 1;
  if (done % 10 === 0 || done === pending.length) console.log(`  ${done}/${pending.length}`);
}

console.log('Done.');
