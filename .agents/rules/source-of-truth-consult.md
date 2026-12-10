---
trigger: always_on
description: "Indica consultar SOURCE_OF_TRUTH.md ante cualquier ambigüedad de diseño, contrato, arquitectura o flujo, usando un índice de líneas para lectura quirúrgica."
---
# Consulta Obligatoria a `SOURCE_OF_TRUTH.md`

- **Ante cualquier ambigüedad, consulta primero:** si surge una duda sobre principios, contratos CLI/Zod, reglas Gherkin, fronteras de módulos, gobernanza dual, defensa en 3 capas, alcance de un cambio o protocolo operativo, lee la sección relevante de `SOURCE_OF_TRUTH.md` antes de asumir o improvisar.
- **Lectura quirúrgica:** usa el índice de líneas de abajo para abrir solo el bloque necesario y evitar *context rot*.
- **Precedencia y escalamiento:** `SOURCE_OF_TRUTH.md` prevalece sobre la referencia histórica en `docs/specbdd-v2/`. Si detectas contradicción entre `SOURCE_OF_TRUTH.md` y el código real en `src/`, o la ambigüedad persiste tras consultarlo, detente y pregunta al humano (o ejecuta `/spec-interview`).

## Índice de Líneas de `SOURCE_OF_TRUTH.md`

| Líneas | Sección | Qué consultar ahí |
| :--- | :--- | :--- |
| `L8-L30` | §1 Visión, Principios y Lean | 4 principios no negociables (`L12-L16`) y mapeo Poppendieck (`L18-L29`). |
| `L32-L49` | §2 Matriz de 13 Brechas | Estado real (B1–B13) y cambios que cierran cada brecha. |
| `L52-L111` | §3 Arquitectura y Fronteras | Mapa de archivos `src/` (`L54-L104`) e invariantes de código (`L106-L111`). |
| `L114-L127` | §4 Triaje por Riesgo y Horizontes | Carril 0, Niveles 1–3 y horizontes `now` / `next` / `future`. |
| `L130-L150` | §5.1 Contrato CLI (`bin/unchained.js`) | Los 13 subcomandos, flags, códigos de salida (`0`/`1`/`2`) y módulos core. |
| `L151-L160` | §5.2 Calidad Gherkin (3 Capas) | Reglas deterministas Capa 1A, Capa 1B (`--corpus`) y Capa 2 semántica. |
| `L162-L245` | §5.3 Contratos Zod Estrictos | Esquemas `.strict()` de `.unchained/*.yaml`, `skills-lock.json` y `delta.yaml` v2. |
| `L246-L251` | §5.4 Normalización Pre-Cambio 5 | Estado de alineación del repositorio previo a Fase 3. |
| `L254-L266` | §6 Gobernanza Dual y 3 Capas | Plano duro vs blando (`L256-L258`) y Defensa Anti-*Reward Hacking* (`L260-L266`). |
| `L269-L281` | §7 Hoja de Ruta Maestra | Fases 0–4 y entregables exactos de los Cambios 1 al 7. |
| `L284-L334` | §8 Protocolo Operativo | Pasos 1–5 (rama/`worktree`, `grilling`, `apply` limpio, `verify` limpio, archivo). |
