import { BadRequestException } from '@nestjs/common';

type FormulaContext = Record<string, any>;

const ALLOWED_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ALLOWED_FUNCTIONS = new Set(['floor', 'ceil', 'round', 'min', 'max', 'abs', 'IF']);

function normalizeFormula(formula: string) {
  return formula.replace(/\bIF\s*\(/g, '__if__(');
}

function compileExpression(formula: string) {
  return normalizeFormula(formula).replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (match) => {
    if (['__if__', 'floor', 'ceil', 'round', 'min', 'max', 'abs', 'true', 'false'].includes(match)) {
      return match;
    }
    return `ctx.${match}`;
  });
}

function validateTokens(formula: string) {
  const sanitized = formula.replace(/__if__/g, 'IF');
  const identifiers = sanitized.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
  for (const identifier of identifiers) {
    if (!ALLOWED_IDENTIFIER.test(identifier)) {
      throw new BadRequestException(`Unsafe identifier in formula: ${identifier}`);
    }
    if (!ALLOWED_FUNCTIONS.has(identifier) && identifier !== 'true' && identifier !== 'false') {
      continue;
    }
  }

  if (/[^0-9A-Za-z_+\-*/().,<>=!&| \t\r\n]/.test(formula)) {
    throw new BadRequestException('Formula contains unsupported characters');
  }

  if (formula.includes('=>') || formula.includes('function') || formula.includes('new ') || formula.includes(';')) {
    throw new BadRequestException('Unsafe formula detected');
  }
}

export function evaluateFormula(rawFormula: string, context: FormulaContext) {
  const formula = (rawFormula || '').trim();
  if (!formula) return 0;
  validateTokens(formula);

  const expression = compileExpression(formula);
  const fn = new Function(
    'ctx',
    `"use strict";
    const floor = Math.floor;
    const ceil = Math.ceil;
    const round = Math.round;
    const min = Math.min;
    const max = Math.max;
    const abs = Math.abs;
    const __if__ = (condition, whenTrue, whenFalse) => condition ? whenTrue : whenFalse;
    return (${expression});
  `,
  );

  try {
    return fn(new Proxy(context, {
      get: (_target, prop) => {
        if (typeof prop === 'symbol') return undefined;
        return context[prop] ?? 0;
      },
    }));
  } catch (error) {
    throw new BadRequestException(`Failed to evaluate formula "${rawFormula}"`);
  }
}
