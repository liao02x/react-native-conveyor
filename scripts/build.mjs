import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const libDir = path.join(rootDir, 'lib');
const moduleDir = path.join(libDir, 'module');
const commonjsDir = path.join(libDir, 'commonjs');
const tscBin = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');

const WORKLET_MODULES = [
  'math.js',
  'engine.js',
  'useConveyorEngine.js',
  'useConveyorPan.js',
];

function runTsc(projectFile) {
  execFileSync(process.execPath, [tscBin, '-p', projectFile], {
    cwd: rootDir,
    stdio: 'inherit',
  });
}

function collectFiles(dir, predicate, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, predicate, acc);
    } else if (entry.isFile() && predicate(entry.name)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function resolveEsmRelativeSpecifier(fromFile, specifier) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return specifier;
  }
  if (/\.(?:[cm]?js|json)$/i.test(specifier)) {
    return specifier;
  }

  const fromDir = path.dirname(fromFile);
  const directJs = path.resolve(fromDir, `${specifier}.js`);
  const directDts = path.resolve(fromDir, `${specifier}.d.ts`);
  if (fs.existsSync(directJs) || fs.existsSync(directDts)) {
    return `${specifier}.js`;
  }

  const trimmed = specifier.replace(/\/+$/, '');
  const indexJs = path.resolve(fromDir, trimmed, 'index.js');
  const indexDts = path.resolve(fromDir, trimmed, 'index.d.ts');
  if (fs.existsSync(indexJs) || fs.existsSync(indexDts)) {
    return `${trimmed}/index.js`;
  }

  throw new Error(
    `[build] Cannot resolve relative ESM specifier "${specifier}" from ${path.relative(rootDir, fromFile)}`,
  );
}

function collectSpecifierLiterals(sourceFile) {
  const literals = [];

  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      literals.push(node.moduleSpecifier);
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      literals.push(node.argument.literal);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      literals.push(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return literals;
}

function rewriteEsmSpecifiersInDir(targetDir) {
  const files = collectFiles(
    targetDir,
    (name) => name.endsWith('.js') || name.endsWith('.d.ts'),
  );

  for (const filePath of files) {
    const source = fs.readFileSync(filePath, 'utf8');
    const sf = ts.createSourceFile(
      filePath,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const literals = collectSpecifierLiterals(sf);
    if (literals.length === 0) {
      continue;
    }

    const edits = [];
    for (const literal of literals) {
      const nextSpec = resolveEsmRelativeSpecifier(filePath, literal.text);
      if (nextSpec !== literal.text) {
        const start = literal.getStart(sf);
        const end = literal.getEnd();
        const quote = source[start];
        edits.push({ start, end, replacement: `${quote}${nextSpec}${quote}` });
      }
    }

    if (edits.length > 0) {
      edits.sort((a, b) => b.start - a.start);
      let updated = source;
      for (const edit of edits) {
        updated =
          updated.slice(0, edit.start) +
          edit.replacement +
          updated.slice(edit.end);
      }
      fs.writeFileSync(filePath, updated, 'utf8');
    }
  }
}

function verifyBuildArtifacts() {
  for (const [label, dir] of [
    ['lib/module', moduleDir],
    ['lib/commonjs', commonjsDir],
  ]) {
    for (const modName of WORKLET_MODULES) {
      const filePath = path.join(dir, modName);
      const content = fs.readFileSync(filePath, 'utf8');
      if (!/['"]worklet['"]/.test(content)) {
        throw new Error(
          `[build] Expected preserved 'worklet' directive in ${label}/${modName}, but none was found.`,
        );
      }
      if (content.includes('__pluginVersion') || content.includes('__workletHash')) {
        throw new Error(
          `[build] Pre-compiled worklet metadata detected in ${label}/${modName}; published JS must leave 'worklet' compilation to the consumer bundler.`,
        );
      }
    }
  }

  const esmFiles = collectFiles(
    moduleDir,
    (name) => name.endsWith('.js') || name.endsWith('.d.ts'),
  );
  for (const filePath of esmFiles) {
    const source = fs.readFileSync(filePath, 'utf8');
    const sf = ts.createSourceFile(
      filePath,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    for (const literal of collectSpecifierLiterals(sf)) {
      if (
        (literal.text.startsWith('./') || literal.text.startsWith('../')) &&
        !/\.(?:[cm]?js|json)$/i.test(literal.text)
      ) {
        throw new Error(
          `[build] Extensionless relative ESM specifier "${literal.text}" remained in ${path.relative(rootDir, filePath)}`,
        );
      }
    }
  }
}

fs.rmSync(libDir, { recursive: true, force: true });

runTsc('tsconfig.build.json');
runTsc('tsconfig.cjs.json');

rewriteEsmSpecifiersInDir(moduleDir);

fs.writeFileSync(
  path.join(moduleDir, 'package.json'),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
  'utf8',
);
fs.writeFileSync(
  path.join(commonjsDir, 'package.json'),
  `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`,
  'utf8',
);

verifyBuildArtifacts();
