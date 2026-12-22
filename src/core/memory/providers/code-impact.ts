import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { computeSha256 } from '../../delta.js';
import type { FederatedChunk, SubIndexProvider } from '../ports.js';
import { phasesToMask } from '../ports.js';
import type { MemoryPhase } from '../schemas.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  countLines,
  normalizeLf,
  walkFilesDeterministic,
} from './provider-utils.js';

export const CODE_IMPACT_ID = 'code-impact' as const;

const ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];

const PHASE_MASK = phasesToMask(ALLOWED_PHASES);
const CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
]);

interface ParsedModuleInfo {
  relPosix: string;
  exports: string[];
  relativeImports: string[];
  lineCount: number;
  updatedAt: string;
}

function isCodeFile(relPosix: string): boolean {
  const ext = path.posix.extname(relPosix).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

function listSrcCodeFiles(workspaceRoot: string): string[] {
  const srcRoot = path.resolve(workspaceRoot, 'src');
  const inner = walkFilesDeterministic(srcRoot, {
    filter: (relPosix) => isCodeFile(relPosix),
  });
  return inner.map((rel) => `src/${rel}`);
}

function getScriptKind(relPosix: string): ts.ScriptKind {
  const ext = path.posix.extname(relPosix).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) {
    return false;
  }
  const modifiers = ts.getModifiers(node);
  if (modifiers === undefined) {
    return false;
  }
  return modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function resolveRelativeImport(
  fromRelPosix: string,
  specifier: string,
  knownFiles: ReadonlySet<string>,
): string | null {
  const fromDir = path.posix.dirname(fromRelPosix);
  const joined = path.posix.normalize(path.posix.join(fromDir, specifier));
  if (joined.startsWith('..')) {
    return null;
  }

  if (knownFiles.has(joined)) {
    return joined;
  }

  const ext = path.posix.extname(joined).toLowerCase();
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.jsx') {
    const stem = joined.slice(0, -ext.length);
    const candidates = [
      `${stem}.ts`,
      `${stem}.tsx`,
      `${stem}.mts`,
      `${stem}.cts`,
      `${stem}.js`,
      `${stem}.mjs`,
      `${stem}.cjs`,
      `${stem}.jsx`,
    ];
    for (const candidate of candidates) {
      if (knownFiles.has(candidate)) {
        return candidate;
      }
    }
  }

  const candidates = [
    `${joined}.ts`,
    `${joined}.tsx`,
    `${joined}.mts`,
    `${joined}.js`,
    `${joined}.mjs`,
    `${joined}/index.ts`,
    `${joined}/index.tsx`,
    `${joined}/index.js`,
    `${joined}/index.mjs`,
  ];
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

function inferDomain(relPosix: string): string {
  const parts = relPosix.split('/');
  if (parts.length >= 3 && parts[0] === 'src' && parts[1] !== undefined) {
    return parts[1].toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'code';
  }
  return 'code';
}

function parseModuleAst(
  relPosix: string,
  sourceText: string,
  updatedAt: string,
): ParsedModuleInfo {
  const normalized = normalizeLf(sourceText);
  const sourceFile = ts.createSourceFile(
    relPosix,
    normalized,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(relPosix),
  );

  const exportSet = new Set<string>();
  const importSet = new Set<string>();

  const recordSpecifier = (specifier: string): void => {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      importSet.add(specifier);
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      recordSpecifier(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
        recordSpecifier(node.moduleSpecifier.text);
      }
      if (node.exportClause !== undefined) {
        if (ts.isNamedExports(node.exportClause)) {
          for (const el of node.exportClause.elements) {
            exportSet.add(el.name.text);
          }
        } else if (ts.isNamespaceExport(node.exportClause)) {
          exportSet.add(node.exportClause.name.text);
        }
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length >= 1
    ) {
      const firstArg = node.arguments[0];
      if (firstArg !== undefined && ts.isStringLiteral(firstArg)) {
        recordSpecifier(firstArg.text);
      }
    } else if (hasExportModifier(node)) {
      if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
        exportSet.add(node.name.text);
      } else if (ts.isClassDeclaration(node) && node.name !== undefined) {
        exportSet.add(node.name.text);
      } else if (ts.isInterfaceDeclaration(node)) {
        exportSet.add(node.name.text);
      } else if (ts.isTypeAliasDeclaration(node)) {
        exportSet.add(node.name.text);
      } else if (ts.isEnumDeclaration(node)) {
        exportSet.add(node.name.text);
      } else if (ts.isModuleDeclaration(node)) {
        exportSet.add(node.name.text);
      } else if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) {
            exportSet.add(decl.name.text);
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return {
    relPosix,
    exports: [...exportSet].sort((a, b) => a.localeCompare(b)),
    relativeImports: [...importSet].sort((a, b) => a.localeCompare(b)),
    lineCount: Math.max(1, countLines(normalized)),
    updatedAt,
  };
}

export const codeImpactProvider: SubIndexProvider = {
  id: CODE_IMPACT_ID,
  kind: 'code-impact',
  rootGlobs: ['src/**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}'],
  allowedPhases: ALLOWED_PHASES,
  idPrefixes: ['src/', 'code:'],

  computeTreeDigest(workspaceRoot: string): string {
    const files = listSrcCodeFiles(workspaceRoot);
    return computeTreeDigest(workspaceRoot, files);
  },

  extractChunks(workspaceRoot: string): FederatedChunk[] {
    const files = listSrcCodeFiles(workspaceRoot);
    if (files.length === 0) {
      return [];
    }

    const fileSet = new Set(files);
    const modules: ParsedModuleInfo[] = [];
    const resolvedImports = new Map<string, string[]>();
    const reverseGraph = new Map<string, Set<string>>();

    for (const relPosix of files) {
      const absPath = path.resolve(workspaceRoot, relPosix);
      let sourceText: string;
      let mtimeMs: number;
      try {
        const stat = fs.statSync(absPath);
        mtimeMs = stat.mtimeMs;
        sourceText = fs.readFileSync(absPath, 'utf8');
      } catch {
        continue;
      }

      const info = parseModuleAst(relPosix, sourceText, new Date(mtimeMs).toISOString());
      modules.push(info);

      const targets = new Set<string>();
      for (const spec of info.relativeImports) {
        const target = resolveRelativeImport(relPosix, spec, fileSet);
        if (target !== null && target !== relPosix) {
          targets.add(target);
          let importers = reverseGraph.get(target);
          if (importers === undefined) {
            importers = new Set<string>();
            reverseGraph.set(target, importers);
          }
          importers.add(relPosix);
        }
      }
      resolvedImports.set(relPosix, [...targets].sort((a, b) => a.localeCompare(b)));
    }

    const chunks: FederatedChunk[] = [];
    for (const mod of modules) {
      const imports = resolvedImports.get(mod.relPosix) ?? [];
      const importedBy = [...(reverseGraph.get(mod.relPosix) ?? [])].sort((a, b) =>
        a.localeCompare(b),
      );
      const basename = path.posix.basename(mod.relPosix);
      const exportsPreview =
        mod.exports.length > 0 ? mod.exports.slice(0, 6).join(', ') : 'no named exports';

      const bodyLines: string[] = [
        `Module: ${mod.relPosix}`,
        `Exports (${String(mod.exports.length)}): ${mod.exports.length > 0 ? mod.exports.join(', ') : 'none'}`,
        `Imports (${String(imports.length)}): ${imports.length > 0 ? imports.join(', ') : 'none'}`,
        `Imported by (${String(importedBy.length)}): ${importedBy.length > 0 ? importedBy.join(', ') : 'none'}`,
      ];
      const bodyRaw = bodyLines.join('\n');

      const summaryParts = [`${mod.relPosix} exports ${exportsPreview}`];
      if (importedBy.length > 0) {
        summaryParts.push(`imported by ${String(importedBy.length)} module(s)`);
      }

      chunks.push({
        chunkId: buildChunkId(CODE_IMPACT_ID, mod.relPosix),
        subIndexId: CODE_IMPACT_ID,
        docId: mod.relPosix,
        noteType: 'code',
        domain: inferDomain(mod.relPosix),
        status: 'active',
        trustLevel: 'human_verified',
        sourcePath: mod.relPosix,
        lineStart: 1,
        lineEnd: mod.lineCount,
        sourceBranch: null,
        sourceChange: null,
        phaseMask: PHASE_MASK,
        anchorsText: [mod.relPosix, ...mod.exports].join(' '),
        title:
          mod.exports.length > 0
            ? `${mod.relPosix} — ${mod.exports.slice(0, 4).join(', ')}`
            : mod.relPosix,
        tagsSymbolsRaw: [basename, ...mod.exports, ...importedBy].join(' '),
        summary: buildSummary(summaryParts.join('; ')),
        bodyRaw,
        contentSha256: computeSha256(bodyRaw),
        updatedAt: mod.updatedAt,
      });
    }

    return chunks;
  },
};
