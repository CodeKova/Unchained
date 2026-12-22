---
schema_version: "1.0"
id: MEM-20261222-V4E151
type: gotcha
title: Checkout manual SHA-256 en GitHub Actions
summary: El repositorio usa formato de objetos Git SHA-256; actions/checkout falla con mismatch sha1/sha256, por lo que CI ejecuta git init --object-format=sha256 y base64 | tr -d '\r\n'.
status: active
domain: ci
tags: []
observed_at: 2026-12-22T18:14:37.743Z
valid_from: 2026-12-22T18:14:37.743Z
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
  - path: .github/workflows/ci.yml
    content_sha256: f3ddc6491d3d8ec421700ceb3221886cd259e1e06b00a6d6890ed0bb72b48516
supersedes: []
superseded_by: null
links: []
---
