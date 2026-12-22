---
schema_version: "1.0"
id: MEM-20261222-QQ8JY6
type: decision
title: Defensa anti-tamper dual-source y politica anchored_only
summary: tamper-check valida integridad combinando apply-lock v2 y git diff con globs protegidos resueltos por resolveProtectedGlobs y politica anchored_only.
status: active
domain: governance
tags: []
observed_at: 2026-12-22T18:14:37.123Z
valid_from: 2026-12-22T18:14:37.123Z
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
  - path: src/core/tamper-check.ts
    ast_signature_sha256: 59777578a715e1b3ae79be704d8d0bc98414327f719cfb25a91e0e77ef4d0cc1
    content_sha256: 9598f39e0941424d11e0909fe32eff7535d3b56d5081a28a5fae1b8ab808b4e3
  - path: src/core/governance-schemas.ts
    symbol: resolveProtectedGlobs
    ast_signature_sha256: cf746d2cfba31d902eec90f45b4bc07caab956cefa7be4bdc3b73d5d5677e210
    content_sha256: 6769a8d789baa6d2a1bc8c65a0bd67bb9487d52ab5a0ec69e62a1ec7785f7f23
supersedes: []
superseded_by: null
links: []
---
