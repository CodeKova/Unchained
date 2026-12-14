Feature: Fundación opt-in de integración local con Laya

  Rule: La inicialización y el perfil mantienen operación offline con Laya deshabilitado por defecto

    @sc-laya-01
    Scenario: Inicialización no interactiva por defecto con Laya deshabilitado sin acceso a red
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta la integración Laya deshabilitada con "laya.enabled" en falso
      And la inicialización completa de forma offline sin exigir Python ni red

    @sc-laya-02
    Scenario: Activación declarativa con flags CLI y actualización quirúrgica mediante force
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador habilita Laya mediante "--laya --laya-model laya"
      And refresca el perfil mediante "--force --no-laya"
      Then el comando retorna código de salida cero
      And el perfil registra inicialmente "laya.enabled" activo con modelo "laya"
      And el refresco con force desactiva "laya.enabled" preservando el resto del perfil sin alterar "invariants.yaml"

    @sc-laya-03
    Scenario: Rechazo cerrado ante flags contradictorios o endpoint fuera de loopback
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --laya --laya-url http://192.168.1.50:8000 --format json"
      Then la ejecución aborta con código de salida 2
      And el reporte indica fallo de validación sin crear el directorio ".unchained"

    @sc-laya-04
    Scenario: Retrocompatibilidad del esquema de perfil sin bloque Laya y resolución de valores por defecto
      Given un perfil ".unchained/project-profile.yaml" válido sin clave "laya"
      When se carga el perfil del proyecto
      And se invoca "resolveLayaConfig"
      Then la validación estricta del perfil finaliza sin errores
      And la configuración resuelta fija "enabled" en falso con endpoint loopback "http://127.0.0.1:8000"

  Rule: El cliente HTTP local degrada limpiamente respetando abstención y frontera arquitectónica

    @sc-laya-05
    Scenario: Degradación tipada del cliente HTTP ante Laya deshabilitado o sidecar inalcanzable
      Given un cliente HTTP nativo de Laya configurado sobre loopback
      When se consulta el cliente con Laya deshabilitado
      And se consulta el cliente ante fallos de red del sidecar
      Then el modo deshabilitado retorna estado "disabled" sin abrir sockets
      And las fallas del sidecar retornan estado "unavailable" sin lanzar excepciones no controladas

    @sc-laya-06
    Scenario: Abstención calibrada debajo del umbral y aislamiento arquitectónico del núcleo
      Given una respuesta de clasificación con confianza inferior al umbral "min_confidence"
      When se aplica la política de abstención del cliente
      And se verifica la frontera arquitectónica mediante "pnpm check:arch"
      Then la evaluación emite veredicto "ABSTAIN" en lugar de forzar una etiqueta
      And el analizador de arquitectura prohíbe importaciones desde "src/core/" hacia "src/integrations/"
