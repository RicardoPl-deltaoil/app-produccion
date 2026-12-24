# Pedidos y órdenes más rápido y en vivo (sobre la versión 96 del portal web)

Aplicado y publicado el 24 dic 2026 como versión 97 del portal web.

## Qué cambia

- **Carga.** Al abrir Producción ya se van pidiendo la pantalla y los datos (antes, dos viajes uno detrás del otro
  al tocar la pestaña). El servidor no abre ninguna hoja si nada cambió. Al recargar, se ve enseguida lo último
  visto en ese equipo (cifrado, como la cartera; se borra al cerrar sesión) mientras llega lo nuevo. La copia diaria
  al histórico ya no demora la primera carga del día.
- **En vivo.** El portal pregunta por un sello cada ~1 s (2 o 3 s si lleva rato quieto; nada con la pestaña
  escondida) y solo relee cuando cambió. Es el mismo método de la app. La pregunta solo mira la caché: no lee
  usuarios ni hojas.
- **Lo que la planta escriba directo en ERP_PLANTA** (la app de siempre) no pasa por el portal: se vuelve a leer
  cada 10 s mientras alguien mira, así que aparece en ~10 s.
- **Avisos** (con el portal abierto): pedido nuevo de facturación para quien programa, orden liberada por calidad
  para quien cierra, y para el auxiliar cuando su pedido se programa, se rechaza o avanza. El número del menú suma
  pedidos por programar y órdenes por cerrar.

## Pasos

Solo cambian cuatro archivos y solo se publica el **portal web**. "API app producción", despachos y cartera no se tocan.

1. Anotar la versión publicada del portal web (96) y exportar del editor `Index.html`, `OrdenesServidor.gs`,
   `SolicitudesServidor.gs` y `Ordenes.html` a una carpeta de respaldo.
2. `python3 -I envivo.py <respaldo> <destino>`. Si alguno de los cuatro no es el de la versión 96, no escribe nada.
3. Pegar los cuatro en el editor y guardar.
4. Desde el editor, con una función temporal que ponga `CURRENT_USER_`, `CURRENT_ROLE_='jefe_produccion'` y
   `CURRENT_MODULES_=['produccion']`: `ordInicio()` debe traer órdenes y pedidos sin aviso, y `ordAlertas()` las
   listas. Borrar la función.
5. Publicar una versión nueva en la implementación del portal web.
6. Entrar, abrir Producción > Pedidos y órdenes y montar un pedido desde otro usuario: debe salir el aviso solo.
   Revisar en Ejecuciones de Apps Script cuánto tardan `ordVer` y `ordInicio`.

Volver atrás: publicar la versión 96.
