---
schema_version: "1.0"
id: MEM-20261222-EQXBAR
type: gotcha
title: Bloqueo de .unchained/memory/adrs/** bajo apply-lock
summary: DEFAULT_MEMORY_ADR_LOCKED_GLOB impide escritura en .unchained/memory/adrs/** mientras .apply-lock.json esta activo; los ADRs deben capturarse fuera del lock.
status: active
domain: governance
tags: []
observed_at: 2026-12-22T18:14:38.326Z
valid_from: 2026-12-22T18:14:38.326Z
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
  - path: src/core/governance-schemas.ts
    symbol: DEFAULT_MEMORY_ADR_LOCKED_GLOB
    ast_signature_sha256: cd2d79fbcb0bfc743cd76403ec1b89b0df6f2e09c51006810494c77984ba7003
    content_sha256: 6769a8d789baa6d2a1bc8c65a0bd67bb9487d52ab5a0ec69e62a1ec7785f7f23
supersedes: []
superseded_by: null
links: []
---
