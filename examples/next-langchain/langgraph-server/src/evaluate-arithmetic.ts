// Bound the work and recursion depth before parsing model-generated input.
export function evaluateArithmetic(expression: string): number {
  if (expression.length > 512) {
    throw new Error('Arithmetic expression is too long');
  }

  // Anchor operands so parsing cannot skip invalid input.
  const number = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/;
  let cursor = 0;

  function skipWhitespace() {
    cursor = expression.length - expression.slice(cursor).trimStart().length;
  }

  function consume(token: string): boolean {
    skipWhitespace();
    if (!expression.startsWith(token, cursor)) {
      return false;
    }
    cursor += token.length;
    return true;
  }

  function parsePrimary(): number {
    if (consume('(')) {
      const value = parseSum();
      if (!consume(')')) {
        throw new Error('Expected a closing parenthesis');
      }
      return value;
    }

    const literal = number.exec(expression.slice(cursor));
    if (!literal) {
      throw new Error('Expected a decimal number');
    }
    cursor += literal[0].length;
    return Number(literal[0]);
  }

  function parseUnary(): number {
    if (consume('+')) return parseUnary();
    if (consume('-')) return -parseUnary();

    const base = parsePrimary();
    // Exponentiation binds more tightly than a unary sign and groups to the right.
    return consume('**') ? base ** parseUnary() : base;
  }

  function parseProduct(): number {
    let value = parseUnary();
    while (true) {
      if (consume('*')) value *= parseUnary();
      else if (consume('/')) value /= parseUnary();
      else if (consume('%')) value %= parseUnary();
      else return value;
    }
  }

  function parseSum(): number {
    let value = parseProduct();
    while (true) {
      if (consume('+')) value += parseProduct();
      else if (consume('-')) value -= parseProduct();
      else return value;
    }
  }

  const result = parseSum();
  if (cursor !== expression.length) {
    throw new Error('Unexpected input in arithmetic expression');
  }
  return result;
}
