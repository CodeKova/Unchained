---
name: spec-verify
description: Auditoría independiente en sesión limpia con `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, auditoría `Must-Be-True`, protocolo adaptativo Nivel 3, juez consultivo no bloqueante y liberación condicional con `unchained unlock`.
disable-model-invocation: true
---

# Contrato de Verificación Independiente en Sesión Limpia (`spec-verify`)

## Propósito
Auditar de forma independiente un cambio implementado con `spec-apply`, validando integridad de oráculos, invariantes, comportamiento observable y heurísticas de proyecto antes de autorizar la liberación del lock.

## 1. Aislamiento en Sesión Limpia
- **Sesión independiente obligatoria:** Ejecuta `spec-verify` siempre en una conversación nueva y limpia (`/clear` o nueva sesión), completamente separada de la sesión que ejecutó `spec-apply`.

## 2. Compuertas Deterministas Bloqueantes (Plano Duro)
Ejecuta en orden y detén la aprobación si cualquiera falla:
1. **Integridad anti-tamper:** `unchained tamper-check --require-lock --strict`
2. **Invariantes del proyecto:** `unchained check-invariants`
3. **Compuertas completas del repositorio:** build, lint, suite completa de tests y validación de arquitectura.

## 3. Auditoría Hacia Atrás de `Must-Be-True`
- Inspecciona `git status` y `git diff` buscando funciones vacías, aserciones relajadas, `.skip`/`.only` o *mocks* abusivos.
- Comprueba cada criterio de la sección `Must-Be-True` en `tasks.md` hacia atrás desde el comportamiento observable real y la evidencia de ejecución.

## 4. Protocolo Adaptativo Nivel 3 (Sin Dependencias npm Extra)
Para cambios clasificados como **Nivel 3** (críticos o de negocio), aplica verificación adaptativa sin añadir dependencias npm nuevas:
- **Si el repositorio destino ya configura herramientas de mutation testing o property-based testing** (ej. Stryker, `fast-check`): ejecútalas como parte de la auditoría.
- **Si no están instaladas:** exige una revisión explícita de casos límite e invariantes contra la implementación y registra la ausencia de tooling automatizado como una **recomendación no bloqueante**.

## 5. Juez Consultivo de Guías de Proyecto (Siempre No Bloqueante)
Evalúa `.unchained/project-guidelines.md` en una sección consultiva dedicada que **nunca** falla el veredicto de verificación:
- `Verdict: PASS | WARN`
- `Confidence: high | medium | low`
- Evidencia por heurística evaluada (`Prefer`, `Avoid`, `Context-Dependent`).
- Sugerencia explícita de promoción a regla determinista en `.unchained/invariants.yaml` cuando se detecten patrones recurrentes.

## 6. Liberación Condicional de Lock
- **Aprobado:** Solo cuando todas las compuertas bloqueantes (secciones 2, 3 y 4 cuando aplique Nivel 3) pasen, emite veredicto aprobatorio y ejecuta `unchained unlock` para liberar `.unchained/.apply-lock.json`.
- **Rechazado:** Si cualquier compuerta bloqueante falla, reporta el fallo con evidencia concreta y **NO** ejecutes `unchained unlock`.

## 7. Cierre con Handoff Factual (`unchained next`)
- Tras emitir el veredicto (y liberar el lock con `unchained unlock` únicamente si fue aprobado), ejecuta `unchained next` y presenta su bloque Markdown factual al usuario como *handoff* listo para copiar tras `/clear` hacia `spec-archive` (o para retomar `spec-apply` si hubo rechazo).

## Guardrails
- Nunca reutilizar la sesión de `spec-apply` para verificar.
- Nunca convertir un `WARN` del juez consultivo en fallo bloqueante.
- Nunca ejecutar `unchained unlock` si existe alguna compuerta bloqueante fallida.
