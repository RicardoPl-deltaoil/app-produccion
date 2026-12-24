# App de producción · Delta Oil

Código del **servidor de producción** (Apps Script del portal) y sus pruebas. La app de celular de producción vive ahora
dentro de la app unificada **Delta Oil Operativa** (repo `app-conductores`, carpeta `produccion/`), que usa la misma
implementación "API app producción" y el mismo usuario y contraseña de la Plataforma Operativa.

La app Android vieja de este repo se retiró (código y compilación). Sus Releases (v0.2.0 a v0.6.1-beta.1) y
`version.json` se conservan sin cambios: los celulares que aún la tengan siguen funcionando y no reciben avisos nuevos. Los datos van al portal
(Apps Script "Tablero Portal Operativo Delta"), hoja propia `PRODUCCION_PORTAL_REGISTRO`
(pestañas `APP_ORDENES` y `APP_EVENTOS`). ERP_PLANTA no se toca.


## Roles
| Rol (portal) | Qué hace en la app |
|---|---|
| `jefe_produccion`, `supervisor` | Monta órdenes y asigna envasadores. Ve bodega 21, programadas y en proceso. Acepta o devuelve el empaque alistado. Programa pausas. Reasigna o anula. |
| `almacenista` | Ve solo el material de empaque de cada orden. Marca lo entregado y toca **Enviar a aprobación**. |
| `envasado` | Ve sus órdenes. Inicia aunque falte material. Reporta pausas no programadas. Cierra y manda a calidad aunque no esté completa. |
| `calidad` | Aprueba total o parcial (ej. 10 hechas, 8 aprobadas). Lo aprobado queda para despachos (`plantaLiberadas`). |

`admin` y `control` actúan como jefe.

## Flujo
Orden: Programada → En proceso ⇄ Pausada → En calidad → Por O2 → Cerrada (Anulada solo si estaba Programada).
Después de calidad, jefe o supervisor revisan el dictamen y escriben la **O2** (orden subida a SIIGO). Sin O2 la orden no se cierra.
Empaque: Pendiente → Por aprobar → Listo (el jefe puede devolver a Pendiente).

## Carpetas
- `portal/PlantaServidor.gs` servidor (archivo nuevo del Apps Script) + `portal/INSTALAR.md` (5 cambios chicos en archivos existentes).
- `test/` pruebas (`npm test`). `servidor-simulado.cjs` simula el doPost con la lógica real de PlantaServidor.gs
  (`node test/servidor-simulado.cjs` → POST http://localhost:8787/api, clave `Prueba123`); ya no sirve pantallas.
