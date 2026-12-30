function invalid(message = 'Expression invalide.') {
  const error = new Error(message);
  error.status = 400;
  error.code = 'calc_invalid_expression';
  return error;
}

function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j += 1;
      const raw = input.slice(i, j);
      if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) throw invalid();
      tokens.push({ type: 'number', value: Number(raw) });
      i = j;
      continue;
    }
    if ('+-*/()%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw invalid();
  }
  return tokens;
}

/**
 * Évalue une expression arithmétique simple sans eval() :
 * nombres, + - * / % et parenthèses. Tout autre caractère est refusé.
 */
export function evaluateExpression(input) {
  if (typeof input !== 'string') throw invalid();
  const expr = input.trim();
  if (!expr) throw invalid('Écris un calcul à effectuer.');
  if (expr.length > 120) throw invalid('Expression trop longue (120 caractères max).');

  const tokens = tokenize(expr);
  if (!tokens.length) throw invalid('Écris un calcul à effectuer.');

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const isOp = (value) => peek()?.type === 'op' && peek().value === value;

  function parseExpression() {
    let left = parseTerm();
    while (isOp('+') || isOp('-')) {
      const op = next().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = next().value;
      const right = parseUnary();
      if ((op === '/' || op === '%') && right === 0) throw invalid('Division par zéro impossible.');
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  }

  function parseUnary() {
    if (isOp('-')) {
      next();
      return -parseUnary();
    }
    if (isOp('+')) {
      next();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const token = next();
    if (!token) throw invalid();
    if (token.type === 'number') return token.value;
    if (token.type === 'op' && token.value === '(') {
      const value = parseExpression();
      if (!isOp(')')) throw invalid();
      next();
      return value;
    }
    throw invalid();
  }

  const value = parseExpression();
  if (pos !== tokens.length) throw invalid();
  if (!Number.isFinite(value)) throw invalid('Calcul impossible.');
  return Math.round(value * 1e10) / 1e10;
}
