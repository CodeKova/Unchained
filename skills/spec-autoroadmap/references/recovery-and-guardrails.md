# Recuperación, Orden Topológico y Guardrails (`spec-autoroadmap`)

Referencia operativa para el orquestador raíz (`spec-autoroadmap`) en Windows PowerShell 5.1 + `Unchained`.

---

## 1. Ordenamiento Topológico y Promoción de `specs-workspace/roadmap.md`

1. **Bootstrap automático de roadmap en Fase 0 (antes de crear ramas `feat/`):**
   - Comprobar `Test-Path specs-workspace/roadmap.md` y `Test-Path specs-workspace/roadmap-sot.md`.
   - Si falta cualquiera de los dos, invocar un subagente dedicado (`roadmap-bootstrap` / `unchained-roadmap-bootstrap`) que ejecute el flujo completo de `/spec-roadmap` (2 rondas fijas de 5 preguntas `A/B/C` al usuario, creación/actualización de ambos archivos y `node bin/unchained.js roadmap-index --reindex`).
   - Validar `node bin/unchained.js roadmap-index --check` en verde antes de construir la cola. Si el usuario cancela o falla el índice, detener *fail-closed* sin crear ramas.
2. **Detección de ítems ya completados:**
   - Leer `## Completed` en `specs-workspace/roadmap.md` y los nombres de carpeta en `specs-workspace/changes/archive/`.
   - Cualquier `<change-id>` presente en alguno de los dos se considera completado y se omite de la cola.
3. **Ordenamiento topológico de `## Active Increment` y `## Next Increment`:**
   - Parsear las viñetas `` - `<change-id>` (Orden N | Depende de: ... | SoT: [roadmap-sot.md#L<inicio>-L<fin>](...) `L<inicio>-L<fin>`) — ... `` en `specs-workspace/roadmap.md`.
   - Unir dependencias declaradas en `Depende de:` (solo cuentan las que **no** estén en `## Completed` ni en `specs-workspace/changes/archive/`).
   - Construir un orden topológico determinista respetando el orden numérico declarado (`Orden N`) cuando no haya dependencias pendientes.
   - Si existe una dependencia circular o una dependencia que no está ni en `## Completed`/`archive/` ni en la cola activa: **detener *fail-closed*** antes de lanzar pilotos.
4. **Promoción automática de `## Next Increment` y rangos SoT:**
   - Al finalizar `## Active Increment` (salvo que el usuario haya pasado `--only-active` o `--only`), encolar los ítems de `## Next Increment` en su orden topológico.
   - Extraer para cada ítem su rango `SoT: [roadmap-sot.md#L<inicio>-L<fin>]` (junto con `shared-architecture` si aplica) para que `s<N>-proposer` lea únicamente esa sección y minimice consumo de contexto.
   - Asociar únicamente las filas de `### Open Questions` cuyo `trigger` o título corresponda al `<change-id>` (ignorando preguntas de releases ajenas como Trusted Publisher).
   - **Prohibido** tocar `## Future Possibilities`.

---

## 2. Recuperación ante Reinicios de Servidor y Reanudación de Sesiones

### A. Reinicio de servidor durante una sesión activa (swarm)
Si llega `[Notice] All your background tasks have been stopped due to server restart`:
1. Ejecutar inmediatamente `swarm{action:"status"}` (en fallback secuencial: `manage_subagents(Action="list")`).
2. Si hay `monitor`, postear `@monitor resume` para reactivar su timer.
3. Si `s<N>-pilot` figura `working` o `waiting`, **no** lanzar un segundo piloto: aguardar con `swarm_wait`.
4. Si `s<N>-pilot` figura `stopped`, revivirlo con un post que lo nombre (`@s<N>-pilot retomá desde el último paso`).
5. Si ya no existe o terminó sin reporte, inspeccionar el estado del repo (tabla B abajo) antes de decidir re-lanzar o detener *fail-closed*.

### B. Matriz de diagnóstico al re-invocar `/spec-autoroadmap`

| Estado detectado en Pre-flight | Diagnóstico | Acción obligatoria |
| :--- | :--- | :--- |
| `main` limpia, sin `.apply-lock.json`, falta `roadmap.md` o `roadmap-sot.md` | Repositorio aún sin roadmap/SoT inicializados | Invocar subagente `roadmap-bootstrap` (`/spec-roadmap`, 2×5 preguntas `A/B/C` + `roadmap-index --reindex`) y validar `roadmap-index --check` antes de crear ramas `feat/` |
| `main` limpia, sin `.apply-lock.json` | Última spec terminó e integró limpio (o no inició) | Construir cola con specs restantes en `roadmap.md` y continuar |
| `main` limpia, pero existe carpeta activa `specs-workspace/changes/<slug>` | Propuesta o archivo interrumpido en `main` | Detener *fail-closed* e informar para revisar/limpiar `changes/<slug>` |
| Rama actual `feat/<slug>` con `.apply-lock.json` activo y workers del swarm vivos | Swarm aún activo o recién interrumpido | **No relanzar**; ejecutar `swarm{action:"status"}` y reanudar el piloto/helpers existentes |
| Rama actual `feat/<slug>` con `.apply-lock.json` activo (sin workers vivos) | Sesión previa interrumpida o frenada durante `apply`/`verify` | Detener *fail-closed*; indicar al usuario si corresponde correr `/spec-verify <slug>` o `/spec-autopilot <slug>` y luego mergear antes de reanudar `/spec-autoroadmap` |
| Rama actual `feat/<slug>` limpia sin `.apply-lock.json` | Spec probablemente verificada pero pendiente de `/spec-archive <slug>` o merge | Detener *fail-closed* e indicar ejecutar `/spec-archive <slug>` o revisar `feat/<slug>` |
| `main` con cambios sin commitear o rama distinta de `main` | Trabajo manual en curso en el workspace | Detener *fail-closed* para no pisar trabajo del usuario |

---

## 3. Matriz de Decisión: Auto-Resuelto vs. Fail-Fast Global

La fuente única de la matriz de decisión (incluyendo Escape Valve en wave paralela, `LANE_REJECTED`, leases de archivo compartido, tamper triage puro/mixto y fallback secuencial) vive en:

- [swarm-protocol.md §6 — Matriz de Decisión: Auto-Resuelto vs. Fail-Fast](../../spec-autopilot/references/swarm-protocol.md#6-matriz-de-decisión-auto-resuelto-vs-fail-fast)

---

## 4. Política de `git push` Automático y Ramas Protegidas (`OQ #5`)

1. Verificar existencia del remoto antes de intentar enviar:
   ```powershell
   git remote get-url origin
   ```
2. **Sin remoto `origin`:** omitir `git push`, registrar `PUSHED_ORIGIN_MAIN: NO (no-remote)` y continuar la cola normalmente (evita fallos espurios en repositorios locales).
3. **Con remoto `origin`:** ejecutar `git push origin main` (**nunca** `--force`).
4. **Rechazo, rama protegida, non-fast-forward, red o autenticación:**
   - **No** reescribir historia ni ejecutar `git push --force` / `git reset --hard`.
   - Preservar el merge local en `main`.
   - Devolver `STATUS: FAILED_MERGE_OR_PUSH` con el error exacto y pasos concretos de recuperación (p. ej. revisar protección de rama, hacer `git pull --rebase` o abrir PR manual desde `main`/rama dedicada antes de reanudar `/spec-autoroadmap`).
   - El orquestador raíz detiene la cola *fail-fast* global.

---

## 5. Comandos Canónicos en Windows PowerShell 5.1

### Pre-flight y Post-flight del Orquestador Raíz (solo lectura)
```powershell
git branch --show-current; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git status --porcelain; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Test-Path .unchained/.apply-lock.json
Test-Path specs-workspace/roadmap.md
Test-Path specs-workspace/roadmap-sot.md
node bin/unchained.js roadmap-index --check; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node bin/unchained.js status --format json; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

### Compuertas reales de cierre en `Unchained` (ejecutadas por `gate-<k>` y `archiver`, nunca en el raíz)
```powershell
pnpm build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm check:arch; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node bin/unchained.js check-invariants; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node bin/unchained.js lint specs-workspace/specs --corpus; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node bin/unchained.js sync --update-lock; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
git remote get-url origin
```

- PowerShell 5.1 **no** soporta `&&` ni `||`; usar siempre `;` y validar `$LASTEXITCODE`.
