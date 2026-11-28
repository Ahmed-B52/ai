import type { DynamicStructuredTool } from '@langchain/core/tools';
import { assert, describe, expect, it, vi } from 'vitest';
import './agent';
import { evaluateArithmetic } from './evaluate-arithmetic';

const { createAgent } = vi.hoisted(() => ({
  createAgent: vi.fn<(options: { tools: DynamicStructuredTool[] }) => void>(),
}));
vi.mock('langchain', () => ({ createAgent }));

it('accepts arithmetic and rejects non-arithmetic at the calculator tool boundary', async () => {
  const calculator = createAgent.mock.calls[0][0].tools.find(
    tool => tool.name === 'calculator',
  );
  assert(calculator);
  await expect(calculator.invoke({ expression: '25 * 4 + 10' })).resolves.toBe(
    'The result of 25 * 4 + 10 is 110',
  );
  await expect(calculator.invoke({ expression: '"2"' })).resolves.toBe(
    'Could not evaluate expression: "2"',
  );
});

describe('evaluateArithmetic', () => {
  it.each([
    ['25 * 4 + 10', 110],
    [' (2 + 3) * -4 / +2 ', -10],
    ['20 / 2 / 5 - 3', -1],
    ['7 % 4', 3],
    ['.5 + 2.5e-1 + 1.', 1.75],
    ['2 ** 3 ** 2', 512],
    ['-2 ** 2 + 2 ** -1', -3.5],
  ])('evaluates %s', (expression, result) => {
    expect(evaluateArithmetic(expression)).toBe(result);
  });

  it.each([
    '',
    '2 +',
    '(2 + 3',
    '2 3',
    '2(3)',
    'number',
    '(2).value',
    'double(2)',
    '1; 2',
    '1 /* comment */ + 2',
    '"2"',
    '1e',
  ])('rejects %j', expression => {
    expect(() => evaluateArithmetic(expression)).toThrow();
  });

  it('rejects oversized expressions', () => {
    expect(() => evaluateArithmetic('1+'.repeat(256) + '1')).toThrow(
      'Arithmetic expression is too long',
    );
  });
});
