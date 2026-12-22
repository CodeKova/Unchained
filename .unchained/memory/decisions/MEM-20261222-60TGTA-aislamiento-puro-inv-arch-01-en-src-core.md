---
schema_version: "1.0"
id: MEM-20261222-60TGTA
type: decision
title: Aislamiento puro INV-ARCH-01 en src/core/
summary: src/core/ no debe importar src/cli/, src/integrations/laya/, ni realizar I/O de red o procesos externos directos.
status: active
domain: core
tags: []
observed_at: 2026-12-22T18:14:36.521Z
valid_from: 2026-12-22T18:14:36.521Z
valid_until: null
source_phase: apply
source_commit: null
source_branch: null
source_change: null
author: agent
trust_level: agent_captured
phase_visibility:
  - explore
  - propose
  - apply
  - verify
  - archive
  - reconcile
anchors:
  - path: src/core/index.ts
    ast_signature_sha256: 78e1b45c6e880fef64062e4d99a4072cbcac805b39f3c96672ad725d2daed352
    content_sha256: 965f09a35860878ecc3bbf56c79adacd8ab8fff9cb16d8d3ff8cf1f999db77ed
  - path: src/core/config.ts
    symbol: resolveMemoryConfig
    ast_signature_sha256: 0d5098bf5f27756c9dd5379a07d522c7cd10f6d3dba6400ea6ab4b37db7af133
    content_sha256: cf5a8026bb2ad1534d32fe2f33646f80f6a5bcb3370e50e39ee06e5a5b5099e5
supersedes: []
superseded_by: null
links: []
---
