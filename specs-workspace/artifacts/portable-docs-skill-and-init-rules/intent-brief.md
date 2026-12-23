# Intent Brief — `portable-docs-skill-and-init-rules`

Portar el sistema documental validado de Unchained (Diátaxis, contratos, sincronización, drift guard e i18n opcional) hacia repositorios externos que adoptan Unchained (greenfield o brownfield, cualquier stack), sin modificar `src/**`.

- **OUT-1:** `skills/spec-init/` instala reglas de estructura y sincronización documental; recomienda `/spec-docs` de inmediato en brownfield y tras ~1 semana o primer incremento real en greenfield.
- **OUT-2:** `skills/spec-docs/` (`SKILL.md` + 7 referencias `.md` planas) ejecuta 3 waves (subagentes, `--swarm`, fallback secuencial), flujo brownfield en 4 pasos, drift guard agnóstico, i18n condicional y `SOURCE_OF_TRUTH.md` neutral.

**Non-goals:** Sin cambios en `src/**`, `package.json#dependencies` ni `publish.yml`; sin portar `WHY_UNCHAINED.md` a repos destino ni fugas de Unchained; sin diluir reglas ni sobrescribir sin confirmación.
