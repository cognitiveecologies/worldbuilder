/**
 * Maintains a bounded, score-sorted (descending) list as items stream in —
 * shared by semantic search (ranking nodes against a query) and AI-suggested
 * edges (ranking node pairs against each other), so both get the same
 * early-skip optimization instead of collecting everything and sorting at
 * the end.
 */
export class TopK<T> {
  private items: { item: T; score: number }[] = [];

  constructor(private readonly limit: number) {}

  consider(item: T, score: number): void {
    if (this.items.length === this.limit && score <= this.items[this.items.length - 1].score) return;
    const insertAt = this.items.findIndex((e) => e.score < score);
    const entry = { item, score };
    if (insertAt === -1) this.items.push(entry);
    else this.items.splice(insertAt, 0, entry);
    if (this.items.length > this.limit) this.items.pop();
  }

  results(): { item: T; score: number }[] {
    return this.items;
  }
}
