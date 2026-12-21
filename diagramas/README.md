# Diagramas funcionales de Enatega

Documentación en español de las aplicaciones web, paneles y apps móviles de
`Iniciar-Enatega.bat`, más los servicios compartidos que hacen falta en el
backend. Los modos mono y multivendedor se inician por separado; comparten
pantallas/código donde corresponde. Las rutas que delimitan el alcance están en
[RUTAS_Y_MODULOS.md](../RUTAS_Y_MODULOS.md); la auditoría de cobertura está en
[BACKEND_FALTANTES.md](../BACKEND_FALTANTES.md).

## Archivos

- [Opción 1: web de pedidos](./01_web_pedidos.md)
- [Opciones 2 y 3: paneles administrativos compartidos](./02_paneles_administracion.md)
- [Opción 3: funciones exclusivas monovendedor](./03_exclusivos_monovendedor.md)
- [Recorrido de alta de negocio y productos](../RECORRIDO_NEGOCIO_PRODUCTOS.me)
- [Servicios transversales: mapas, moneda y notificaciones](./04_servicios_transversales.md)
- [App móvil de cliente](./05_app_cliente_movil.md)
- [App móvil de repartidor](./06_app_repartidor.md)
- [App móvil de tienda/vendedor](./07_app_tienda.md)
- [MapLibre, geocodificación y rutas](./08_mapas_maplibre.md)
- [Taxi: viajes, tarifas, conductores y administración](./09_taxi.md)

## Cómo leerlos

Cada módulo incluye tres vistas paso a paso:

1. **Secuencia:** quién llama a quién y en qué orden.
2. **Actividad:** acciones, decisiones, errores y caminos alternativos.
3. **Proceso:** responsabilidades entre persona, aplicación, backend, base de
   datos y proveedor externo.

Los diagramas de actividad y proceso usan `flowchart` de Mermaid con inicio,
acciones, decisiones y finales. Mermaid no tiene un tipo nativo
`activityDiagram`.

- `[ACTUAL]` indica comportamiento implementado y comprobado en el backend
  local.
- `[PARCIAL]` indica que existe solo lectura, autenticación o datos de demo.
- `[PENDIENTE]` indica el trabajo que se debe implementar; no representa una
  API que ya funcione.
- Las flechas discontinuas en secuencias señalan una llamada pendiente.

Los diagramas distinguen entre los flujos actuales de Django GraphQL, el portal
REST independiente y las funciones aún parciales o pendientes. Taxi incluye
operación persistente con cobro en efectivo, pero no pagos online ni
suscripciones en vivo. No implican que todo el frontend esté completo ni que
las integraciones externas estén configuradas para producción.
