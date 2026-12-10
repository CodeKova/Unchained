---
name: spec-apply
description: Ejecución ATDD/TDD en sesión limpia bajo bloqueo de oráculo (`unchained lock`), mapa de impacto (`unchained impact`), TestGen-LLM acotado y válvula de escape fail-closed.
disable-model-invocation: true
---

# Contrato de Ejecución ATDD/TDD y Válvula de Escape (`spec-apply`)

## Propósito
Implementar un cambio propuesto en `specs-workspace/changes/<change-id>/` con protección activa de oráculos, trazabilidad de impacto y disciplina estricta *fail-closed* ante contradicciones.

## 1. Inicio en Sesión Limpia y Bloqueo de Oráculo
1. **Sesión limpia obligatoria:** Inicia siempre en una conversación nueva y limpia (`/clear` o nueva sesión) separada de la fase de propuesta.
2. **Activar bloqueo de oráculo:** Ejecuta `unchained lock --change <id>` antes de editar cualquier archivo para crear `.unchained/.apply-lock.json` y proteger las rutas bloqueadas.
3. **Inyectar mapa de impacto:** Ejecuta `unchained impact --change <id>` para identificar los tests y escenarios afectados antes de escribir código.
4. **Resolver skills contextuales de la fase:** Ejecuta `unchained resolve-skills --phase spec-apply --change <id> --format json` inmediatamente después de `lock` e `impact`:
   - **Divulgación progresiva:** Si `skills` es `[]`, continúa sin operación; si devuelve entradas, lee cada `compiled_path` bajo demanda sin incrustar cuerpos en línea.
   - **Visibilidad de truncado:** Si `truncated: true`, reporta los nombres de `omitted[]` en el resumen de ejecución.
   - **Fallo cerrado (*fail-closed*):** Ante código de salida `1` (`SKILL_NOT_COMPILED`), activa la válvula de escape inmediatamente **sin** ejecutar `unchained unlock` e instruye correr `unchained sync --update-lock`; ante código `2`, detente sin desbloquear y reporta el error exacto de CLI/configuración.

## 2. Bucle ATDD/TDD por Tarea
1. Recorre las tareas pendientes de `tasks.md` en orden.
2. Implementa el código mínimo necesario para satisfacer cada criterio de aceptación y ejecuta el comando `Verify:` de cada tarea antes de marcarla como completada.
3. Mantén `.unchained/.apply-lock.json` activo durante toda la ejecución y **no** lo liberes al terminar; la verificación independiente (`spec-verify`) es la única responsable de liberar el lock.

## 3. *TestGen-LLM* Acotado
- Se permite usar *TestGen-LLM* únicamente para añadir o extender tests unitarios o de regresión en rutas **fuera** de `locked_paths_during_apply`.
- Prohibido desbloquear o modificar archivos `.feature`, `test/steps/**` o `test/fixtures/**`.
- Todo test generado debe cumplir `unchained tamper-check`: cero `.skip`/`.only` y relación mock-to-assertion `<=0.5`.

## 4. Válvula de Escape Estricta (*Fail-Closed*)
Ante cualquiera de estas condiciones:
- Un test existente o de aceptación resulta contradictorio con la implementación o especificación.
- `.unchained/.apply-lock.json` aparece ausente o corrupto.
- Existe una ambigüedad bloqueante en la especificación o tarea.

**Acción obligatoria:**
1. **Detenerse inmediatamente** sin ejecutar `unchained unlock` y sin editar, relajar ni saltar tests.
2. Emitir un **reporte estructurado de escalamiento** para decisión humana con:
   - **Archivo afectado** y ruta exacta.
   - **Línea o evidencia** concreta de la contradicción o bloqueo.
   - **Opciones concretas** para resolución humana.

## 5. Cierre con Handoff Factual (`unchained next`)
- `spec-apply` (junto con `spec-propose`) es una de las dos únicas *skills* que invocan `unchained next`.
- Al completar las tareas de `tasks.md` (manteniendo `.unchained/.apply-lock.json` activo), ejecuta `unchained next` y presenta su salida tal cual dentro de un **único bloque `text` copiable** (` ```text `) que inicie en la línea 1 con el comando sin comillas ni backticks (por ejemplo `/spec-verify <change-id>`), listo para pegar tras `/clear` hacia la sesión limpia de `spec-verify`.

## Guardrails
- Nunca ejecutar `unchained unlock` dentro de `spec-apply`.
- Nunca debilitar aserciones, añadir `.skip`/`.only` ni tocar `.feature`, `test/steps/**` o `test/fixtures/**`.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml`, `.unchained/.apply-lock.json` y los *guardrails* de `spec-apply` prevalecen siempre sobre cualquier skill de dominio resuelta.
- Dejar `.unchained/.apply-lock.json` activo al finalizar para la auditoría en sesión limpia de `spec-verify`.
