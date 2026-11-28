import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './[runId]/stream/route';
import { POST } from './route';

async function submit(text: string) {
  return POST(
    new Request('http://localhost/api/test-chat', {
      method: 'POST',
      body: JSON.stringify({ messages: [{ parts: [{ type: 'text', text }] }] }),
    }),
  );
}

function reconnect(runId: string) {
  return GET(
    new NextRequest(
      `http://localhost/api/test-chat/${runId}/stream?startIndex=2`,
    ),
    { params: Promise.resolve({ runId }) },
  );
}

describe('test chat reconnection', () => {
  afterEach(() => vi.useRealTimers());

  it('resumes each interrupted run with its own ID even when submitted at the same time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const first = await submit('first message');
    const second = await submit('second message');
    const firstId = first.headers.get('x-workflow-run-id');
    const secondId = second.headers.get('x-workflow-run-id');
    assert.ok(firstId && secondId);
    expect(firstId).not.toBe(secondId);
    expect(first.headers.get('cache-control')).toBe('no-store');
    expect(await first.text()).not.toContain('"type":"finish"');

    const response = await reconnect(firstId);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-workflow-stream-tail-index')).toBe('5');
    const stream = await response.text();
    expect(stream).toContain('first message');
    expect(stream).not.toContain('second message');
    expect(stream).not.toContain('"type":"text-start"');
    expect(stream).toContain('"type":"finish"');
    expect(await (await reconnect(secondId)).text()).toContain(
      'second message',
    );
  });

  it('returns the same 404 for unknown and expired IDs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const post = await submit('private message');
    const runId = post.headers.get('x-workflow-run-id');
    assert.ok(runId);
    expect((await reconnect(runId)).status).toBe(200);
    // Move the clock without running the cleanup timer.
    vi.setSystemTime(Date.now() + 5 * 60 * 1000);

    const unknown = await reconnect('unknown');
    const expired = await reconnect(runId);
    expect(unknown.status).toBe(404);
    expect(expired.status).toBe(404);
    expect(expired.headers.get('cache-control')).toBe('no-store');
    expect(await unknown.json()).toEqual({ error: 'Run not found' });
    expect(await expired.json()).toEqual({ error: 'Run not found' });
  });
});
