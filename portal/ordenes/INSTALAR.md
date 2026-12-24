# Pedidos y órdenes dentro de Producción (Apps Script "Tablero Portal Operativo Delta")

Une la pantalla de Solicitudes (publicada en la versión 94) con la de órdenes, como una pestaña dentro de Producción,
guarda el histórico de órdenes para analizar y deja lista la app para trabajar sobre ERP_PLANTA.

Ya está aplicado en el portal web (versión 96). Lo siguiente (más rápido y en vivo) está en `INSTALAR-envivo.md`.

| Rol | Qué ve | Qué puede hacer |
| --- | --- | --- |
| aux_facturacion | Solo sus pedidos, con la etapa y las horas de cada uno | Pedir y anular |
| jefe_produccion | Pedidos y todas las órdenes | Programar, cruzar con una orden que ya existe, rechazar y cerrar con O2 |
| despachos | En Producción, solo las órdenes | Cerrar con O2 |
| supervisor, control | Las órdenes, si tienen Producción | Cerrar con O2 |
| gerencia, analyst | Las órdenes, si tienen Producción | Solo consulta |
| admin | Todo | Todo |

Las órdenes salen en pestañas y abren en **Liberadas**, las que esperan la O2. Quien puede cerrarlas ve cuántas
hay en el menú Producción y en la pestaña "Pedidos y órdenes".

**Cruzar** enlaza un pedido con una orden activa del mismo producto, de cualquier cantidad. No escribe en
ERP_PLANTA: solo se anota en APP_SOLICITUDES (PRODUCCION_PORTAL_REGISTRO), que gana sola la columna `cruce`.
Un cruce equivocado se deshace con "Quitar cruce".

**Tiempos.** Al cerrar con O2 sale el resumen de la orden (programada, material alistado, envasado, calidad,
O2) y cuánto tardó cada paso. La pestaña Cerradas muestra los últimos 30 días y, con "Desde / Hasta", cualquier
fecha: no se borra nada. Son horas de reloj: cuentan noches y descansos.

**Histórico para analizar.** Hoja nueva `HISTORICO_ORDENES` en ERP_PLANTA: una fila por orden con envasado
terminado (las de la app y todas las de la app de siempre), con la hora de cada paso, los minutos de cada uno,
las paradas por motivo, los operarios y el pedido. Se actualiza al cerrar con O2 y una vez al día. No agrega ni
cambia columnas en las hojas que ya existen. Las columnas propias de análisis van a la derecha de las de siempre.
De las órdenes de la app de siempre no hay hora de programación, calidad ni O2 (allí no se registran). Tampoco
queda el día en que empezaron: si duraron más de un día, sus minutos de envasado salen vacíos o más cortos.

## Pasos

1. Anotar la versión publicada del portal web (la 94 al escribir esto) y de "API app producción" (la 95), y
   respaldar PortalConfig, Código, Index, Produccion, PlantaServidor, SolicitudesServidor y Solicitudes.
2. Exportar PortalConfig.gs, Código.gs, Index.html, Produccion.html y PlantaServidor.gs y correr
   `python3 -I integrar.py <origen> <destino>`. Si el portal cambió, falla sin escribir nada. Pegar los cinco.
3. Reemplazar **SolicitudesServidor**. Crear el script **OrdenesServidor** al FINAL de la lista y el HTML
   **Ordenes**; crear después los scripts **PlantaErp** y **PlantaHistorico**. Borrar el HTML **Solicitudes**,
   que ya no se usa.
4. Probar en /dev. **Programar escribe de verdad en ERP_PLANTA › PROGRAMACION**: borrar la fila de prueba al
   terminar. Cruzar no escribe allí, pero marca el pedido: quitar el cruce de prueba. No cerrar con O2 órdenes
   reales. Abrir "Pedidos y órdenes" crea `HISTORICO_ORDENES` (una hoja nueva).
5. Ejecutar `adminCrearHistorico` una vez desde el editor y revisar la hoja.
6. Publicar una versión nueva SOLO en la implementación del portal web. No tocar "API app producción" ni la de
   despachos. El cambio de PlantaServidor llega a la app solo cuando se publique su implementación (ver abajo).
7. Configuración › Usuarios: crear el usuario `aux_facturacion` y confirmar los roles `jefe_produccion` y
   `despachos`.

Volver atrás: publicar la versión anterior.

## Después: la app sobre ERP_PLANTA (paso aparte, con su propia aprobación)

La app del celular no cambia; cambia de dónde lee su servidor. Está **apagado** hasta que se prenda desde el editor.

1. Cerrar las órdenes que la app tenga abiertas (las de APP_ORDENES dejan de verse al prender).
2. Publicar una versión nueva de **"API app producción"** (anotar la anterior). Sin esto la app sigue como antes,
   así que no se debe prender el modo sin haber publicado.
3. `adminErpConsulta`: la app muestra las órdenes de ERP_PLANTA. Material, calidad y O2 se guardan en la hoja
   nueva `APP_SEGUIMIENTO`; no se escribe en las hojas de la app de siempre. **Desde ese día, toda orden que la
   planta termine queda esperando en Calidad** hasta que calidad la dictamine en la app, y después la O2.
4. `adminErpCompleto` (solo cuando lo anterior funcione): la app también crea, inicia, pausa y cierra en
   PROGRAMACION, PARADAS y REGISTRO_OPERARIOS, con el formato de siempre. **Cada orden se trabaja en una sola
   app.** Anular sigue en la app de siempre. Probar primero con una sola orden y abrirla después en la app de
   siempre para confirmar que la lee bien.

Volver atrás: `adminErpApagar` (no borra nada).
