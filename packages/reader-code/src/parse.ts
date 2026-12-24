import type { CodeSymbol } from '@p32/core';
import { parseSync, Visitor } from 'oxc-parser';
import type {
  BindingPattern,
  Expression,
  Program,
  Span,
  SpreadElement,
  Statement,
} from 'oxc-parser';

/** What we need from a source file. Only this file knows which parser is used. */
export interface ParsedFile {
  /** Import texts as written, such as './map.ts' or 'react'. */
  imports: string[];
  /** Imports whose target is only known when the code runs, as written. */
  dynamic: string[];
  symbols: CodeSymbol[];
  /** Why nothing could be read from the file. */
  error?: string;
}

/** Returns empty lists when the file cannot be parsed. */
export function parseScript(path: string, text: string): ParsedFile {
  try {
    const { program, errors } = parseSync(path, text, {
      preserveParens: false,
      // Many React projects keep JSX in .js files.
      ...(path.endsWith('.js') && { lang: 'jsx' as const }),
    });
    // After a small mistake the parser goes on. After a big one there is no program left.
    const failed = program.body.length === 0 ? errors[0] : undefined;
    return {
      ...findImports(program, text),
      symbols: findSymbols(program, lineFinder(text)),
      ...(failed && { error: failed.message }),
    };
  } catch (error) {
    return { imports: [], dynamic: [], symbols: [], error: (error as Error).message };
  }
}

// A longer one says nothing more to the person.
const MAX_WRITTEN = 80;

function findImports(program: Program, text: string): Pick<ParsedFile, 'imports' | 'dynamic'> {
  const found = new Set<string>();
  const dynamic = new Set<string>();
  const addLiteral = (node?: { type: string; value?: unknown } | null): boolean => {
    if (node?.type !== 'Literal' || typeof node.value !== 'string') return false;
    found.add(node.value);
    return true;
  };
  const addCall = (call: Span, target: Expression | SpreadElement | undefined) => {
    if (!target || addLiteral(target)) return;
    const [only, ...others] = target.type === 'TemplateLiteral' ? target.quasis : [];
    if (only && others.length === 0) found.add(only.value.cooked ?? only.value.raw);
    else dynamic.add(text.slice(call.start, call.end).replace(/\s+/g, ' ').slice(0, MAX_WRITTEN));
  };
  new Visitor({
    ImportDeclaration: (node) => addLiteral(node.source),
    ExportNamedDeclaration: (node) => addLiteral(node.source),
    ExportAllDeclaration: (node) => addLiteral(node.source),
    ImportExpression: (node) => addCall(node, node.source),
    // import x = require('x')
    TSExternalModuleReference: (node) => addLiteral(node.expression),
    CallExpression(node) {
      if (node.callee.type === 'Identifier' && node.callee.name === 'require')
        addCall(node, node.arguments[0]);
    },
  }).visit(program);
  return { imports: [...found], dynamic: [...dynamic] };
}

type LineOf = (offset: number) => number;

function findSymbols(program: Program, lineOf: LineOf): CodeSymbol[] {
  const exportedLater = namesExportedLater(program);
  const symbols: CodeSymbol[] = [];

  const add = (name: string, kind: string, exported: boolean, start: number, end: number) => {
    const last = symbols.at(-1);
    // Overloads of one function count as one symbol.
    if (kind === 'function' && last?.kind === kind && last.name === name) {
      last.endLine = lineOf(end);
      return;
    }
    symbols.push({ name, kind, line: lineOf(start), endLine: lineOf(end), exported });
  };

  for (const statement of program.body) {
    const isDefault = statement.type === 'ExportDefaultDeclaration';
    const isExport = isDefault || statement.type === 'ExportNamedDeclaration';
    const node = isExport ? statement.declaration : statement;
    if (!node) continue;

    if (node.type === 'VariableDeclaration') {
      for (const { id, init, start, end } of node.declarations) {
        for (const name of namesIn(id)) {
          const exported = isExport || exportedLater.has(name);
          const isFunction = id.type === 'Identifier' && isFunctionValue(init);
          if (exported || isFunction)
            add(name, isFunction ? 'function' : node.kind, exported, start, end);
        }
      }
      continue;
    }

    const kind = kindOf(node);
    if (!kind) continue;
    const name = 'id' in node && node.id && 'name' in node.id ? node.id.name : 'default';
    add(name, kind, isExport || exportedLater.has(name), statement.start, statement.end);
  }
  return symbols;
}

function kindOf(node: Statement | Expression | { type: string }): string | undefined {
  switch (node.type) {
    case 'FunctionDeclaration':
    case 'TSDeclareFunction':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return 'function';
    case 'ClassDeclaration':
    case 'ClassExpression':
      return 'class';
    case 'TSInterfaceDeclaration':
      return 'interface';
    case 'TSTypeAliasDeclaration':
      return 'type';
    case 'TSEnumDeclaration':
      return 'enum';
  }
}

const isFunctionValue = (node: Expression | null): boolean =>
  node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';

/** Names in `export { a, b as c }` and `export default a`. */
function namesExportedLater(program: Program): Set<string> {
  const names = new Set<string>();
  for (const node of program.body) {
    if (node.type === 'ExportNamedDeclaration' && !node.source) {
      for (const { local } of node.specifiers) if ('name' in local) names.add(local.name);
    } else if (node.type === 'ExportDefaultDeclaration' && node.declaration.type === 'Identifier') {
      names.add(node.declaration.name);
    }
  }
  return names;
}

/** All names a declaration creates, also in `const { a, b: [c] } = x`. */
function namesIn(pattern: BindingPattern): string[] {
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name];
    case 'AssignmentPattern':
      return namesIn(pattern.left);
    case 'ArrayPattern':
      return pattern.elements.flatMap((item) =>
        !item ? [] : namesIn(item.type === 'RestElement' ? item.argument : item),
      );
    case 'ObjectPattern':
      return pattern.properties.flatMap((item) =>
        namesIn(item.type === 'RestElement' ? item.argument : item.value),
      );
  }
}

/** Turns a character offset into a line number, starting at 1. */
function lineFinder(text: string): LineOf {
  const starts = [0];
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return (offset) => {
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (starts[middle]! <= offset) low = middle + 1;
      else high = middle;
    }
    return low;
  };
}
