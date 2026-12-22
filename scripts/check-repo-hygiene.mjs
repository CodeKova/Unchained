import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

// 1. Consolidates inv-proposal-01: active proposal.md files must declare Risk Tier.
const changesDir = path.join(root, 'specs-workspace', 'changes');
if (fs.existsSync(changesDir)) {
  for (const entry of fs.readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive') {
      continue;
    }
    const proposalPath = path.join(changesDir, entry.name, 'proposal.md');
    if (fs.existsSync(proposalPath) && !/Risk Tier/i.test(fs.readFileSync(proposalPath, 'utf8'))) {
      errors.push(`Missing Risk Tier in ${path.relative(root, proposalPath)}`);
    }
  }
}

// 2. Consolidates inv-evals-hygiene-01: evals/results/ in .gitignore and dist-evals outside package.json#files.
const gitignorePath = path.join(root, '.gitignore');
if (!fs.existsSync(gitignorePath)) {
  errors.push('Missing .gitignore');
} else {
  const lines = fs
    .readFileSync(gitignorePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim());
  if (!lines.includes('evals/results/')) {
    errors.push('Missing evals/results/ in .gitignore');
  }
}

const packageJsonPath = path.join(root, 'package.json');
if (!fs.existsSync(packageJsonPath)) {
  errors.push('Missing package.json');
} else {
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  if (Array.isArray(pkg.files) && pkg.files.some((file) => /dist-evals/.test(file))) {
    errors.push('dist-evals must not be in package.json#files');
  }
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error(err);
  }
  process.exit(1);
}
