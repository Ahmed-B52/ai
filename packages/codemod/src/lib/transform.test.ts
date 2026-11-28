import { execFileSync } from 'child_process';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { transform } from './transform';

vi.mock('child_process', () => ({ execFileSync: vi.fn() }));

describe('transform process arguments', () => {
  beforeEach(() => {
    vi.mocked(execFileSync).mockReset().mockReturnValue('');
  });

  it('passes paths, patterns and quoted option values without a shell', () => {
    const source = 'project with spaces & $metadata';
    const codemod = 'v7/mod with spaces & $metadata';

    transform(codemod, source, {
      dry: true,
      print: true,
      verbose: true,
      jscodeshift:
        '--run-in-band --ignore-pattern="**/skip me/**" --label=\'a & $b\' --title=two\\ words --empty ""',
    });

    expect(execFileSync).toHaveBeenCalledExactlyOnceWith(
      process.execPath,
      [
        require.resolve('jscodeshift/bin/jscodeshift.js'),
        '-t',
        path.resolve(__dirname, `../codemods/${codemod}.js`),
        path.resolve(source),
        '--parser',
        'tsx',
        '--ignore-pattern=**/node_modules/**',
        '--ignore-pattern=**/.*/**',
        '--ignore-pattern=**/dist/**',
        '--ignore-pattern=**/build/**',
        '--ignore-pattern=**/*.min.js',
        '--ignore-pattern=**/*.bundle.js',
        '--dry',
        '--print',
        '--verbose',
        '--run-in-band',
        '--ignore-pattern=**/skip me/**',
        '--label=a & $b',
        '--title=two words',
        '--empty',
        '',
      ],
      { encoding: 'utf8', stdio: 'pipe', shell: false },
    );
  });

  it('rejects an unterminated option value before launching jscodeshift', () => {
    expect(() =>
      transform('v4/replace-baseurl', '.', { jscodeshift: '--label="open' }),
    ).toThrow('Unterminated quote or escape in --jscodeshift options');
    expect(execFileSync).not.toHaveBeenCalled();
  });
});
