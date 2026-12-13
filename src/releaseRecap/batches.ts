/** Recheck the host after every yield. No partial observation leaves the iterator. */
export async function readBatches<T>(steps: Generator<void, T | undefined>, stillCurrent: () => boolean) {
  while (stillCurrent()) {
    const next = steps.next();
    if (next.done) return next.value;
    await new Promise<void>(resume => setImmediate(resume));
  }
  steps.return(undefined);
}
