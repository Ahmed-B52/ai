import { randomUUID } from 'node:crypto';
import type { UIMessageChunk } from 'ai';

const runLifetimeMs = 5 * 60 * 1000;

const globals = globalThis as typeof globalThis & {
  testChatRuns?: Map<string, { chunks: UIMessageChunk[]; expiresAt: number }>;
};

// Next.js may load these routes in separate modules in the same process.
const runs = (globals.testChatRuns ??= new Map());

export function storeTestChatRun(chunks: UIMessageChunk[]) {
  // The anonymous test client uses the run ID as a bearer credential.
  const runId = `test-run-${randomUUID()}`;
  runs.set(runId, { chunks, expiresAt: Date.now() + runLifetimeMs });
  setTimeout(() => runs.delete(runId), runLifetimeMs).unref();
  return runId;
}

export function getTestChatRun(runId: string) {
  const run = runs.get(runId);
  if (!run) return undefined;
  if (run.expiresAt <= Date.now()) {
    runs.delete(runId);
    return undefined;
  }
  return run.chunks;
}
