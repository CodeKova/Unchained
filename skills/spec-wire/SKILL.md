---
name: spec-wire
description: Gestión explícita y aislada por fase de cables de skills externas en `.unchained/wires/<phase>.yaml` (`wire`, `unwire`, `list`) con verificación determinista.
disable-model-invocation: true
---

# Contrato de Cableado Explícito por Fase (`spec-wire`)

## Propósito
Conectar, desconectar o listar skills externas en los manifiestos aislados por fase bajo `.unchained/wires/<phase>.yaml` únicamente bajo solicitud explícita del humano, evitando inyección implícita o filtración entre fases.

## Fases Cableables Permitidas
Únicamente las 4 fases cableables (`WIRABLE_SKILL_PHASES`) admiten manifiestos en `.unchained/wires/`:
- `spec-explore` → `.unchained/wires/spec-explore.yaml`
- `spec-propose` → `.unchained/wires/spec-propose.yaml`
- `spec-apply` → `.unchained/wires/spec-apply.yaml`
- `spec-verify` → `.unchained/wires/spec-verify.yaml`

Cualquier otra fase (`spec-init`, `spec-interview`, `spec-roadmap`, `spec-reconcile`, `spec-archive`, `spec-migrate-speckit`, `spec-wire`) es **no cableable** y debe rechazarse en modo *fail-closed*.

## Operaciones Soportadas
1. **`wire <skill> --to <phase>` o `wire <skill> --to all`:**
   - Para una sola fase, edita únicamente `.unchained/wires/<phase>.yaml`.
   - Para `--to all`, actualiza explícitamente los 4 archivos `.unchained/wires/<phase>.yaml` (nunca escribas comodines `*`).
   - Verifica que `<skill>` exista en `.unchained/skills-registry.yaml` y que su `SKILL.md` local exista antes de cablear; si falta en el registro, agrégalo primero con su `source` local.
   - Operación idempotente ante `(skill, phase)` duplicado: actualiza sus señales opcionales (`paths`, `tags`, `keywords`) o no realiza cambios sin duplicar la entrada.
2. **`unwire <skill> --from <phase|all>`:**
   - Elimina la entrada `<skill>` del manifiesto objetivo `.unchained/wires/<phase>.yaml` (o de los 4 archivos si `--from all`).
3. **`list`:**
   - Inspecciona los 4 archivos `.unchained/wires/<phase>.yaml` y presenta un resumen de los cables activos por fase (y sus señales opcionales).

## Verificación Obligatoria Post-Mutación
Tras cualquier operación `wire` o `unwire`, ejecuta siempre:
1. `unchained sync --update-lock`
2. `unchained resolve-skills --phase <target> --format json` (para cada fase modificada)

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Presenta un único bloque `text` copiable (` ```text `) cuyo formato es:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-explore <slug>` o `/spec-propose <change-id>`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.
- Esta *skill* emite un *handoff* LLM recomendado; no delega el cierre a automatización externa de *handoff*.

## Guardrails
- **Bloqueo activo (`apply-lock`):** Si `.unchained/.apply-lock.json` existe y está activo, **aborta inmediatamente** cualquier mutación (`wire` o `unwire`) sin tocar archivos.
- **Rechazo *fail-closed*:** Rechaza fases no cableables, archivos `SKILL.md` locales inexistentes y auto-cableado (`skill === phase`).
- **Sin comodines ni fuentes remotas:** Nunca escribas `*` en `.unchained/wires/` ni descargues skills desde URLs remotas.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml` y `.unchained/.apply-lock.json` prevalecen siempre sobre cualquier skill cableada.
