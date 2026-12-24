# Instalar Solicitudes de pedidos en el portal (Apps Script "Tablero Portal Operativo Delta")

Base: código del portal leído el 23 dic 2026 (incluye el cambio de pausas, versión 93).

1. Respaldar los archivos actuales.
2. Archivos nuevos: script **SolicitudesServidor** (al final de la lista) y HTML **Solicitudes**.
3. Reemplazar completos: **PortalConfig**, **Código**, **PortalEstilos** e **Index**.
   Si el portal cambió después de la fecha de arriba, no pegar estos cuatro: exportar el código actual y correr
   `python3 -I integrar.py <origen> <destino>` (falla si algo ya no coincide). `SolicitudesServidor.gs` debe estar en `<origen>`.
4. Probar en /dev. **Programar escribe de verdad en ERP_PLANTA › PROGRAMACION** (columnas A:Q); borrar la fila de prueba al terminar.
5. Publicar una versión nueva en la implementación del portal web. No tocar las de despachos ni la de la app.
6. Configuración › Usuarios: crear el usuario con rol `aux_facturacion`, y confirmar que el jefe tenga rol `jefe_produccion`.

Volver atrás: publicar la versión anterior. La pestaña `APP_SOLICITUDES` de PRODUCCION_PORTAL_REGISTRO puede quedarse.
