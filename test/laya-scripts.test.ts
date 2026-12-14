import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shPath = path.join(repoRoot, 'scripts', 'laya-sidecar.sh');
const psPath = path.join(repoRoot, 'scripts', 'laya-sidecar.ps1');
const gitattributesPath = path.join(repoRoot, '.gitattributes');

describe('Laya native sidecar scripts (static & portability contracts)', () => {
  it('keeps scripts/laya-sidecar.sh strictly LF and enforces it in .gitattributes', () => {
    const shBuffer = fs.readFileSync(shPath);
    expect(shBuffer.includes(0x0d)).toBe(false);

    const shContent = shBuffer.toString('utf8');
    expect(shContent.startsWith('#!/usr/bin/env bash\n')).toBe(true);

    const gitattributes = fs.readFileSync(gitattributesPath, 'utf8');
    expect(gitattributes).toContain('scripts/*.sh text eol=lf');
  });

  it('embeds pinned version 0.6.0, reviewed revision, loopback 127.0.0.1, idle unload 300, and secret protection in both scripts', () => {
    const shContent = fs.readFileSync(shPath, 'utf8');
    const psContent = fs.readFileSync(psPath, 'utf8');

    for (const content of [shContent, psContent]) {
      expect(content).toContain('0.6.0');
      expect(content).toContain('reviewed');
      expect(content).toContain('127.0.0.1');
      expect(content).toContain('300');
      expect(content).toContain('laya[serve]==');
      expect(content).toContain('LAYA_API_KEY');
      expect(content).toContain('/health');
    }

    expect(shContent).toContain('chmod 600');
    expect(psContent).toContain('icacls');
  });

  it('passes bash -n syntax check when bash is available', () => {
    const check = spawnSync('bash', ['-n', shPath], { encoding: 'utf8', windowsHide: true });
    if (check.error) {
      // bash not installed on this runner; skip static shell check gracefully
      return;
    }
    expect(check.status).toBe(0);
  });

  it('passes PowerShell AST parser check when powershell.exe is available', () => {
    const cmd = `$errors = $null; [System.Management.Automation.Language.Parser]::ParseFile('${psPath.replace(/'/g, "''")}', [ref]$null, [ref]$errors) | Out-Null; if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }`;
    const check = spawnSync('powershell.exe', ['-NoProfile', '-Command', cmd], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (check.error) {
      return;
    }
    expect(check.status).toBe(0);
  });
});
