# Pestaña Órdenes en el portal (Apps Script "Tablero Portal Operativo Delta")

Muestra las órdenes activas de la app por etapa (Almacén, Envasado, Calidad, Liberada) y deja cerrar con la O2 las liberadas.
Ven: despachos, jefe_produccion, supervisor, admin, control y gerencia (solo consulta). La app no cambia.

1. Anotar la versión publicada del portal web y respaldar PortalConfig, Código, PortalEstilos e Index.
2. Archivos nuevos al FINAL de la lista: script **OrdenesServidor** y HTML **Ordenes**.
3. Exportar los cuatro archivos actuales y correr `python3 -I integrar.py <origen> <destino>`; pegar los resultados.
4. Probar en /dev (sin cerrar órdenes reales).
5. Publicar versión nueva SOLO en la implementación del portal web. No tocar las de despachos ni la de la app.

Volver atrás: publicar la versión anterior.
