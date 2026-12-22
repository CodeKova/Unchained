# Intent Brief — `docs-architecture-and-drift-guard`

Eliminar el mantenimiento manual duplicado y las 23 brechas forenses (`docs-audit-phase1.md`) instaurando una arquitectura *docs-as-code* (Diátaxis *Hub + Spokes*), paridad bilingüe por niveles y guardrails deterministas en CI sin dependencias nuevas.

- **OUT-1:** Reestructurar la documentación con roles excluyentes (`README.md` ~235L dual GitHub/npmjs, `docs/USER_GUIDE.md` hub ~400L, `docs/reference/*`, `docs/guides/*`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `CHANGELOG.md`, `evals/README.md`, `docs/archive/laya-adoption.md`).
- **OUT-2:** Reconstruir `AGENTS.md` compacto (`<= 100L`, EN-only, *Punteros sobre Copias*), sostener paridad EN/ES obligatoria solo en Tier A (`README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`; Tier B opcional; Tier C EN-only con stub ES de `SOURCE_OF_TRUTH.md`) y definir cuándo y cómo agentes y skills actualizan la documentación.
- **OUT-3:** Blindar contra deriva con 6 guardrails deterministas offline (`pnpm check:docs`, `verify-release.mjs --pr-check`, `smoke-pack.mjs`) cableados a `.unchained/invariants.yaml` y CI.

**Non-goals:** Sin SSG, sin nuevas dependencias npm de producción, sin espejado 1:1 Tier C y sin alterar `src/core/`.
