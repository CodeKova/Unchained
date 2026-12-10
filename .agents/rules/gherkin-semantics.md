---
trigger: glob
globs: "**/*.feature, openspec/changes/**/specs/**/*.md"
description: "Reglas semánticas BDD (Capa 2, <80 líneas) aplicadas al redactar o revisar escenarios Gherkin y especificaciones."
---
# Reglas Semánticas BDD (Capa 2)

- **Declarativo sobre imperativo:** describe estado y regla de negocio, nunca clics, selectores CSS/XPath ni sentencias SQL.
- **Un comportamiento por escenario:** si necesitas más de un `When`, divide en escenarios separados.
- **Precondiciones `Given`:** asume preparación vía API, CLI o *fixtures*, nunca navegando la UI.
- **Resultados `Then` observables:** toda verificación debe expresar un cambio verificable en salida, estado o código de retorno.
- **Datos realistas:** evita placeholders vacíos (`foo`, `bar`, `test123`); usa nombres y valores del dominio.
- **Reutilización de pasos:** antes de inventar un paso nuevo, revisa el vocabulario existente (`unchained steps`) para evitar paráfrasis duplicadas.
- **Regla segura `Background + Rule`:** jamás coloques `Background` a nivel de `Feature` si el archivo contiene bloques `Rule`.
