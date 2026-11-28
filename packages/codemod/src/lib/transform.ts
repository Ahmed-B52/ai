import { execFileSync } from 'child_process';
import debug from 'debug';
import path from 'path';
import type { TransformOptions } from './transform-options';

const log = debug('codemod:transform');
const error = debug('codemod:transform:error');

function parseJscodeshiftOptions(options: string): string[] {
  // Honor quoting and escaping without performing any shell expansion.
  const tokens = /\s+|'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)|[^\s'"\\]+/sy;
  const args: string[] = [];
  let arg: string | undefined;

  while (tokens.lastIndex < options.length) {
    const match = tokens.exec(options);
    if (!match) {
      throw new Error('Unterminated quote or escape in --jscodeshift options');
    }

    const [token, singleQuoted, doubleQuoted, escaped] = match;
    if (/^\s/.test(token)) {
      if (arg !== undefined) {
        args.push(arg);
        arg = undefined;
      }
    } else {
      arg =
        (arg ?? '') +
        (singleQuoted ??
          doubleQuoted?.replace(/\\(["\\$`])/g, '$1') ??
          escaped ??
          token);
    }
  }

  if (arg !== undefined) {
    args.push(arg);
  }
  return args;
}

function buildArgs(
  codemodPath: string,
  targetPath: string,
  options: TransformOptions,
): string[] {
  // Ignoring everything under `.*/` covers `.next/` along with any other
  // framework build related or otherwise intended-to-be-hidden directories.
  const args = [
    '-t',
    codemodPath,
    targetPath,
    '--parser',
    'tsx',
    '--ignore-pattern=**/node_modules/**',
    '--ignore-pattern=**/.*/**',
    '--ignore-pattern=**/dist/**',
    '--ignore-pattern=**/build/**',
    '--ignore-pattern=**/*.min.js',
    '--ignore-pattern=**/*.bundle.js',
  ];

  if (options.dry) {
    args.push('--dry');
  }

  if (options.print) {
    args.push('--print');
  }

  if (options.verbose) {
    args.push('--verbose');
  }

  if (options.jscodeshift) {
    args.push(...parseJscodeshiftOptions(options.jscodeshift));
  }

  return args;
}

export type TransformErrors = {
  transform: string;
  filename: string;
  summary: string;
}[];

function parseErrors(transform: string, output: string): TransformErrors {
  const errors: TransformErrors = [];
  const errorRegex = /ERR (.+) Transformation error/g;
  const syntaxErrorRegex = /SyntaxError: .+/g;

  let match;
  while ((match = errorRegex.exec(output)) !== null) {
    const filename = match[1];
    const syntaxErrorMatch = syntaxErrorRegex.exec(output);
    if (syntaxErrorMatch) {
      const summary = syntaxErrorMatch[0];
      errors.push({ transform, filename, summary });
    }
  }

  return errors;
}

function parseNotImplementedErrors(
  transform: string,
  output: string,
): TransformErrors {
  const notImplementedErrors: TransformErrors = [];
  const notImplementedRegex = /Not Implemented (.+): (.+)/g;

  let match;
  while ((match = notImplementedRegex.exec(output)) !== null) {
    const filename = match[1];
    const summary = match[2];
    notImplementedErrors.push({ transform, filename, summary });
  }

  return notImplementedErrors;
}

export function transform(
  codemod: string,
  source: string,
  transformOptions: TransformOptions,
  options: { logStatus: boolean } = { logStatus: true },
): { errors: TransformErrors; notImplementedErrors: TransformErrors } {
  if (options.logStatus) {
    log(`Applying codemod '${codemod}': ${source}`);
  }
  const codemodPath = path.resolve(__dirname, `../codemods/${codemod}.js`);
  const targetPath = path.resolve(source);
  // Invoke the installed JavaScript entry point directly, including on Windows
  // where the package manager's command shim would require a shell.
  const jscodeshift = require.resolve('jscodeshift/bin/jscodeshift.js');
  const args = buildArgs(codemodPath, targetPath, transformOptions);
  const stdout = execFileSync(process.execPath, [jscodeshift, ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    shell: false,
  });
  const errors = parseErrors(codemod, stdout);
  const notImplementedErrors = parseNotImplementedErrors(codemod, stdout);
  if (options.logStatus) {
    if (errors.length > 0) {
      errors.forEach(({ transform, filename, summary }) => {
        error(
          `Error applying codemod [codemod=${transform}, path=${filename}, summary=${summary}]`,
        );
      });
    }

    if (notImplementedErrors.length > 0) {
      log(
        `Some files require manual changes. Please search your codebase for \`FIXME(@ai-sdk-upgrade-v5): \` comments and follow the instructions to complete the upgrade.`,
      );
      notImplementedErrors.forEach(({ transform, filename, summary }) => {
        log(
          `Not Implemented [codemod=${transform}, path=${filename}, summary=${summary}]`,
        );
      });
    }
  }

  return { errors, notImplementedErrors };
}
