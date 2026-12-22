---
schema_version: "1.0"
id: MEM-20261222-BPJB80
type: domain
title: Politica consultiva de memory check y hallazgos fail-closed
summary: "memory check opera de forma consultiva en CI (fail_ci_on_orphaned_anchors: false), pero residual-secret e invalid-frontmatter siguen siendo fail-closed via checkMemoryRot."
status: active
domain: memory
tags: []
observed_at: 2026-12-22T18:14:38.928Z
valid_from: 2026-12-22T18:14:38.928Z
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
  - path: src/core/memory/rot-checker.ts
    symbol: checkMemoryRot
    ast_signature_sha256: cb0530bbbe8c3b8ef87d422aa92e39f6f53a02047674b1823860bcabdf5f3785
    content_sha256: 324eadd130594dff86128e8b8a1cf1e99bc7966926705b0259c75a73a1cf2653
supersedes: []
superseded_by: null
links: []
---
