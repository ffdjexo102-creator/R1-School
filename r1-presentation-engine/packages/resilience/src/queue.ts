/**
 * Deterministic FIFO async request queue preventing concurrent rate-limit bursts.
 */
export class RequestQueue {
  private active = 0;
  private readonly pending: Array<() => void> = [];
  private readonly maxConcurrent: number;

  constructor(maxConcurrent = 1) {
    this.maxConcurrent = Math.max(1, Math.floor(maxConcurrent));
  }

  get activeCount(): number {
    return this.active;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  async enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.pending.push(resolve);
      });
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.pending.shift();
      next?.();
    }
  }
}
