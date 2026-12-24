# Montar órdenes desde el portal (jefe de producción)

Sin instalar ni publicar. Cambia solo el **portal web**; "API app producción", despachos y cartera no se tocan.

## Qué agrega

En Producción > Pedidos y órdenes, el jefe de producción y el admin ven el panel **Montar órdenes**:

- **Una orden**: producto, cantidad, fecha, herramienta, prioridad, lote y observaciones.
- **Desde archivo**: CSV con `producto;cantidad;fecha;prioridad;herramienta;lote;observaciones`. Revisa fila por fila
  antes de escribir, deja corregir en pantalla y monta todo junto.
- **Quitar** y **Deshacer carga**: borran solo órdenes que montó el portal y nadie ha iniciado. Queda copia.

Cada orden es una fila de ERP_PLANTA > PROGRAMACION (columnas A:Q). No se crean hojas ni columnas en ERP_PLANTA.
En PRODUCCION_PORTAL_REGISTRO se crea sola la pestaña `APP_CARGAS` la primera vez.

## Antes de publicar

- Avisar a Portal Operativo y mirar la bitácora común: una versión nueva publica **todo** lo que haya en el editor,
  también cambios de otros proyectos que sigan sin publicar.
- El usuario del jefe de producción debe tener el rol `jefe_produccion`.

## Pasos

1. Anotar la versión publicada del portal web y exportar del editor `OrdenesServidor.gs` y `SolicitudesServidor.gs`
   a una carpeta de respaldo (y `MontarServidor.gs` y `Montar.html` si ya existieran).
2. `python3 -I integrar.py <respaldo> <destino>`. Si algo no está como se espera, no escribe nada.
3. En el editor: pegar `SolicitudesServidor.gs` y `OrdenesServidor.gs`; crear el archivo de script **MontarServidor**
   (al final de la lista) y el archivo HTML **Montar**. Guardar.
4. En `/dev`: abrir Producción > Pedidos y órdenes > Montar órdenes. Subir un CSV de prueba y revisar (no escribe).
5. Con permiso para escribir en ERP_PLANTA: montar **una** orden de prueba, confirmar que se ve en la app de planta
   y quitarla con "Quitar". El portal nunca ha montado una orden en ERP_PLANTA real, así que esta prueba es la que vale.
6. Publicar una versión nueva en la implementación del portal web.
7. Avisar la versión nueva y a cuál volver (bitácora común).

Volver atrás: publicar la versión anterior. Las órdenes ya montadas se quedan en ERP_PLANTA; se quitan desde el
panel antes de volver atrás, o a mano en la hoja.
