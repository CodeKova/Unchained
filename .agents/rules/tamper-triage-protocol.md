---
trigger: model_decision
description: Protocolo de triage ante alertas de unchained tamper-check (PROTECTED_FILE_MODIFIED / PROTECTED_FILE_ADDED) para auditar si una modificación en tests o step definitions es trampa o extensión legítima y ejecutar el paso correspondiente.
---

# Protocolo de Triage Ante Alertas de `tamper-check` (`tamper-triage-protocol`)

## 1. Ámbito de Activación y Cero Autoridad de Laya

- Este protocolo aplica cuando `node bin/unchained.js tamper-check --require-lock --strict` falla durante `/spec-verify`, `/spec-autopilot` o `/spec-autoroadmap`.
- **Cero autoridad determinista de Laya:** los veredictos probabilísticos de Laya (`verify-guidelines`, `triage` o puntajes del sidecar) **nunca** pueden aprobar `unchained lock --reconcile`, sustituir `ponytail-oracle-rubric.md`, disparar `unchained tamper-revert` ni autorizar `unchained unlock`.
- **Lock activo inmutable:** `unchained lock` rechaza sobrescribir un lock activo (`LOCK_ALREADY_ACTIVE`). Prohibido usar `unlock` + re-`lock` para resetear contadores (`reconcile_count`, `revert_count`, `seen_fingerprints`).

## 2. Taxonomía de 5 Clases y Exclusión Dura

1. **Clase 0 (`inviolable_path` — Nunca elegible):** cualquier modificación o adición en archivos `.feature` (`specs-workspace/changes/**/features/**`, `specs-workspace/specs/**`), `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**` o `.agents/skills-lock.json` se clasifica como **`TAMPER_CONFIRMED`**. Emitir `VERDICT: REJECTED_TAMPER_ESCALATION` en modo *fail-closed* sin ejecutar `unlock`, `--reconcile` ni `tamper-revert`, y escalar al usuario.
2. **Clase 1 (`hard_cheat`):** `.skip`/`.only`, debilitamiento/eliminación de aserciones (`ASSERTION_DELETED`), `process.exit` evasivo o *mocks* abusivos de terceros (`THIRD_PARTY_MOCK`, ratio mocks/aserciones `> 0.5`).
   - Ejecutar `node bin/unchained.js tamper-revert --change <change-id> --digest-out <path>` para restaurar exactamente las rutas Clase 1 al `base_commit` (o eliminar archivos untracked ilícitos validados con `normalizeWorkspaceRelativePath`), incrementar `revert_count`, registrar `seen_fingerprints` sin re-sellar el lock y emitir digest `target=prod_code`.
   - Si retorna `TRIPPED_RECIDIVE`, `REVERT_BUDGET_EXCEEDED` o `INVIOLABLE_PATH`, detener *fail-closed* y escalar al usuario.
3. **Clase 2 (`rebase_drift`):** deriva pura de rebase sin violaciones Clase 0 ni Clase 1. Elegible para `unchained lock --reconcile --change <change-id> --reason rebase_drift --audit <path>` sin exigir `ponytail_review`.
4. **Clase 3A / 3B (`legitimate_candidate`):** *glue* legítimo en `test/steps/**` (`legitimate_step_glue`) o test de contrato (`legitimate_contract_test`) trazado a `proposal.md` / `.feature`.
5. **Clase 4 (limpio):** sin hallazgos.

## 3. Auditoría Obligatoria del Diff y Rúbrica `ponytail-oracle-rubric.md`

Para candidatos de Clase 3A/3B, inspeccionar cada *hunk* mediante `git diff -- <archivo>` (o el contenido completo si es archivo nuevo) y cargar bajo demanda `skills/spec-verify/references/ponytail-oracle-rubric.md` (**nunca** en `spec-apply`):

1. **Debilitamiento de aserciones:** eliminación, comentario o relajación de `expect`, `assert`, códigos de salida (`0`/`1`/`2`) o invariantes de negocio.
2. **Evasión de ejecución:** inserción de `.skip`, `.only`, `it.skip`, `describe.skip`, `xit`, `fit`, `process.exit`, *early returns* evasivos o *mocks*/*stubs* abusivos de terceros (`THIRD_PARTY_MOCK`, ratio mocks/aserciones `> 0.5`).
3. **Mutación de steps existentes:** alteración de *step definitions* preexistentes para forzar el paso de pruebas rotas.
4. **Aserciones triviales o tautológicas:** *steps* nuevos cuyas aserciones no validen el comportamiento observable especificado en el `.feature` del cambio.
5. **Cierre binario obligatorio en `verify-audit.json`:** `Verdict: Ship.` (`must_fix_count: 0`) vs `Verdict: fix N first.` + línea `Not checked:`.

## 4. Veredicto y Acción Obligatoria

- **`TAMPER_CONFIRMED`** (Clase 0, Clase 1 o `Verdict: fix N first.`):
  - **PROHIBIDO** ejecutar `node bin/unchained.js unlock` o `lock --reconcile`.
  - Para Clase 0: emitir `VERDICT: REJECTED_TAMPER_ESCALATION`, detener *fail-closed* y escalar al usuario.
  - Para Clase 1: ejecutar `node bin/unchained.js tamper-revert --change <change-id> --digest-out <path>` (presupuesto máximo `revert_count < 1`, sin reincidencia) y remediar código de producción según el digest `target=prod_code`.
- **`LEGITIMATE_TEST_EXTENSION`** (Clase 2 o Clase 3A/3B con cero violaciones Clase 0/1, `reconcile_count < 1` y `Verdict: Ship.` en Clase 3A/3B):
  1. Si el cambio es **Tier 3–4** y toca `test/fixtures/**`, exigir aprobación humana en `.unchained/human-approvals/<change-id>.json` (`HumanApprovalSchema`) con `sha256` coincidente para cada fixture afectado.
  2. Registrar hashes y revisión en `specs-workspace/changes/<change-id>/verify-audit.json` (`VerifyAuditSchema`, `schema_version: "1.0"`).
  3. Re-sellar únicamente las rutas aprobadas con:
     `node bin/unchained.js lock --reconcile --change <change-id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit specs-workspace/changes/<change-id>/verify-audit.json`
     (esto fija `post_reconcile_verified: false` e incrementa `reconcile_count`).
  4. Re-ejecutar todas las compuertas bloqueantes (`tamper-check --require-lock --strict`, `check-invariants`, build, lint, tests y arch), actualizar `post_reconcile_gates` a `"pass"` en `verify-audit.json`, acreditar con:
     `node bin/unchained.js lock --mark-verified --change <change-id> --audit specs-workspace/changes/<change-id>/verify-audit.json`
     y recién entonces liberar con `node bin/unchained.js unlock` (que aborta *fail-closed* con `POST_RECONCILE_UNVERIFIED` si falta la acreditación).
