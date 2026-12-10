# Project Guidelines (Consultivo — No Bloqueante)

Estas heurísticas guían las decisiones de diseño durante `/spec-propose`, `/spec-apply` y la evaluación consultiva de `/spec-verify`. Todo axioma no negociable pertenece a `.unchained/invariants.yaml`.

## Prefer
- Preferir composición de módulos pequeños y funciones puras para lógica de negocio frente a jerarquías de herencia.
- Preferir tipos discriminados y validación en bordes (Zod) frente a comprobaciones defensivas repetidas.
- Preferir *fakes* en memoria o directorios temporales reales (`mkdtemp`) frente a *mocks* frágiles del sistema de archivos.

## Avoid
- Evitar abstracciones especulativas para capacidades que aún están en el horizonte *Posibilidades Futuras*.
- Evitar incorporar nuevas dependencias npm cuando el problema se resuelve en <40 líneas claras de código estándar.

## Context-Dependent
- Optimización de rendimiento con caché en disco: aplicar solo si `unchained lint --corpus` supera los 2 segundos en 100 archivos.
- División en un nuevo sub-módulo: justificar en `design.md` cuando existan al menos dos consumidores reales.
