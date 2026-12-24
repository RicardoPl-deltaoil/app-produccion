# Pedidos y órdenes dentro de Producción (Apps Script "Tablero Portal Operativo Delta")

Une la pantalla de Solicitudes (publicada en la versión 94) con la de órdenes, como una pestaña dentro de Producción.

| Rol | Qué ve | Qué puede hacer |
| --- | --- | --- |
| aux_facturacion | Solo sus pedidos, con la etapa de cada uno | Pedir y anular |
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
O2) y cuánto tardó cada paso. La pestaña Cerradas guarda ese registro 30 días, y cada pedido muestra sus horas
desde que se montó. Son horas de reloj: cuentan noches y descansos. No hace falta crear columnas: salen de las
horas que la app ya guarda.

Las órdenes de la app pasan por Almacén, Envasado, Calidad y Liberada. Las de ERP_PLANTA solo por Almacén,
Envasado y Terminada, porque allí no se registra calidad ni O2. Las de ERP_PLANTA que siguen "Programada"
con fecha de hace más de 7 días no se listan.

## Pasos

1. Anotar la versión publicada del portal web (la 94 al escribir esto) y respaldar PortalConfig, Código, Index,
   Produccion, SolicitudesServidor y Solicitudes.
2. Exportar PortalConfig.gs, Código.gs, Index.html y Produccion.html y correr
   `python3 -I integrar.py <origen> <destino>`. Si el portal cambió, falla sin escribir nada. Pegar los cuatro.
3. Reemplazar **SolicitudesServidor**. Crear el script **OrdenesServidor** al FINAL de la lista y el HTML
   **Ordenes**. Borrar el HTML **Solicitudes**, que ya no se usa.
   PlantaServidor no se toca: el del editor ya debe tener el cierre con O2 (el de la versión 95 de la API).
4. Probar en /dev. **Programar escribe de verdad en ERP_PLANTA › PROGRAMACION**: borrar la fila de prueba al
   terminar. Cruzar no escribe allí, pero marca el pedido: quitar el cruce de prueba. No cerrar con O2 órdenes
   reales.
5. Publicar una versión nueva SOLO en la implementación del portal web. No tocar "API app producción" ni la de
   despachos.
6. Configuración › Usuarios: crear el usuario `aux_facturacion` y confirmar los roles `jefe_produccion` y
   `despachos`.

Volver atrás: publicar la versión anterior.
