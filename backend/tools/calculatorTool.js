import { Type } from '@google/genai';

const SAFE_FUNCTIONS = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  log: (x) => Math.log(x),
  log10: (x) => Math.log10(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
};

const SAFE_CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

const tokenize = (expr) => {
  const tokens = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount += 1;
        if (dotCount > 1) {
          throw new Error(`Invalid numeric literal near "${numStr}."`);
        }
        numStr += expr[i];
        i += 1;
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid number "${numStr}"`);
      }
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      const lower = ident.toLowerCase();
      if (lower in SAFE_FUNCTIONS) {
        tokens.push({ type: 'func', value: lower });
      } else if (lower in SAFE_CONSTANTS) {
        tokens.push({ type: 'number', value: SAFE_CONSTANTS[lower] });
      } else {
        throw new Error(`Unsupported identifier "${ident}"`);
      }
      continue;
    }

    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Disallowed character "${ch}" in mathematical expression`);
  }

  return tokens;
};

/**
 * Recursive-descent arithmetic evaluator. Does NOT use eval or Function.
 */
const evaluateSafeExpression = (expr) => {
  const tokens = tokenize(expr);
  if (tokens.length === 0) {
    throw new Error('Expression is empty');
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  const parseExpression = () => {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = () => {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) {
        throw new Error('Division or modulo by zero');
      }
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else left %= right;
    }
    return left;
  };

  const parsePower = () => {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = () => {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = () => {
    const token = peek();
    if (!token) {
      throw new Error('Unexpected end of expression');
    }

    if (token.type === 'number') {
      consume();
      return token.value;
    }

    if (token.type === 'func') {
      const fnName = consume().value;
      if (peek()?.type !== 'op' || peek().value !== '(') {
        throw new Error(`Expected "(" after function "${fnName}"`);
      }
      consume();
      const args = [];
      if (!(peek()?.type === 'op' && peek().value === ')')) {
        args.push(parseExpression());
        while (peek()?.type === 'op' && peek().value === ',') {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error(`Expected ")" after arguments to "${fnName}"`);
      }
      consume();

      if (args.length === 0) {
        throw new Error(`Function "${fnName}" requires at least one argument`);
      }
      if (fnName === 'pow' && args.length !== 2) {
        throw new Error('Function "pow" requires exactly 2 arguments');
      }
      if (
        ['sqrt', 'abs', 'round', 'floor', 'ceil', 'log', 'log10'].includes(fnName) &&
        args.length !== 1
      ) {
        throw new Error(`Function "${fnName}" requires exactly 1 argument`);
      }
      const result = SAFE_FUNCTIONS[fnName](...args);
      if (!Number.isFinite(result)) {
        throw new Error(`Function "${fnName}" produced a non-finite result`);
      }
      return result;
    }

    if (token.type === 'op' && token.value === '(') {
      consume();
      const value = parseExpression();
      if (peek()?.type !== 'op' || peek().value !== ')') {
        throw new Error('Mismatched parentheses');
      }
      consume();
      return value;
    }

    throw new Error(`Unexpected token "${token.value}"`);
  };

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token "${tokens[pos].value}"`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Calculation produced a non-finite result');
  }
  return result;
};

export const calculatorTool = {
  name: 'calculator',
  description:
    'Evaluate validated arithmetic and mathematical expressions (supports +, -, *, /, %, ^, parentheses, and safe functions sqrt, abs, round, floor, ceil, pow, min, max, log, log10).',
  requiresApproval: false,
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description: 'Mathematical expression to evaluate, e.g. "(18 / 12) * 8" or "pow(1.05, 3)".',
      },
      precision: {
        type: Type.INTEGER,
        description: 'Optional decimal rounding precision (0 to 10).',
      },
    },
    required: ['expression'],
  },
  validate(args) {
    if (!args || typeof args !== 'object') {
      return { valid: false, error: 'Arguments must be an object.' };
    }
    const expression = typeof args.expression === 'string' ? args.expression.trim() : '';
    if (!expression) {
      return { valid: false, error: 'Argument "expression" is required.' };
    }
    if (expression.length > 200) {
      return { valid: false, error: 'Expression exceeds maximum length of 200 characters.' };
    }

    let precision = 4;
    if (args.precision !== undefined) {
      const parsed = Number(args.precision);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10) {
        return { valid: false, error: 'Argument "precision" must be an integer between 0 and 10.' };
      }
      precision = parsed;
    }

    return { valid: true, sanitizedArgs: { expression, precision } };
  },
  async execute(args) {
    try {
      const rawValue = evaluateSafeExpression(args.expression);
      const factor = Math.pow(10, args.precision);
      const roundedValue = Math.round((rawValue + Number.EPSILON) * factor) / factor;

      return {
        success: true,
        data: {
          expression: args.expression,
          result: roundedValue,
          rawResult: rawValue,
        },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: `Calculation error: ${error.message}`,
      };
    }
  },
};
