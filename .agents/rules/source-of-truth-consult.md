---
trigger: always_on
description: "Indica consultar SOURCE_OF_TRUTH.md ante cualquier ambigüedad de diseño, contrato, arquitectura o flujo, usando un índice de líneas para lectura quirúrgica."
---
# Consulta Obligatoria a `SOURCE_OF_TRUTH.md`

- **Ante cualquier ambigüedad, consulta primero:** si surge una duda sobre principios, contratos CLI/Zod, reglas Gherkin, fronteras de módulos, gobernanza dual, defensa en 3 capas, alcance de un cambio o protocolo operativo, lee la sección relevante de `SOURCE_OF_TRUTH.md` antes de asumir o improvisar.
- **Lectura quirúrgica:** usa el índice de líneas de abajo para abrir solo el bloque necesario y evitar *context rot*.
- **Precedencia y escalamiento:** `SOURCE_OF_TRUTH.md` prevalece sobre la documentación histórica archivada en `archive/`. Si detectas contradicción entre `SOURCE_OF_TRUTH.md` y el código real en `src/`, o la ambigüedad persiste tras consultarlo, detente y pregunta al humano (o ejecuta `/spec-interview`).

## Índice de Líneas de `SOURCE_OF_TRUTH.md`

| Líneas | Sección | Qué consultar ahí |
| :--- | :--- | :--- |
| `L8-L30` | §1 Visión, Principios y Lean | 4 principios no negociables (`L12-L16`) y mapeo Poppendieck (`L18-L29`). |
| `L32-L98` | §2 Arquitectura y Fronteras | Mapa actual del repositorio (`L34-L90`) e invariantes de código (`L92-L97`). |
| `L100-L114` | §3 Triaje por Riesgo y Horizontes | Carril 0, Niveles 1–3 y horizontes `now` / `next` / `future`. |
| `L118-L135` | §4.1 Contrato CLI (`bin/unchained.js`) | Los 13 subcomandos, flags, códigos de salida (`0`/`1`/`2`) y módulos core. |
| `L137-L146` | §4.2 Calidad Gherkin (3 Capas) | Reglas deterministas Capa 1A, Capa 1B (`--corpus`) y Capa 2 semántica. |
| `L148-L232` | §4.3 Contratos Zod Estrictos | Esquemas `.strict()` de `.unchained/*.yaml`, `skills-lock.json` y `delta.yaml` v2. |
| `L234-L247` | §5 Gobernanza Dual y 3 Capas | Plano duro vs blando (`L236-L238`) y Defensa Anti-*Reward Hacking* (`L240-L246`). |
| `L249-L300` | §6 Protocolo Operativo | Pasos 1–5 (rama/`worktree`, `grilling`, `apply` limpio, `verify` limpio, archivo). |
