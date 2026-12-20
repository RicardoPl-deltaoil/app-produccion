# App de producción · Delta Oil

App Android (Capacitor) para las órdenes de envasado. Reemplaza el simulador 0.2.0.
Usa el **mismo usuario y contraseña de la Plataforma Operativa**. Los datos van al portal
(Apps Script "Tablero Portal Operativo Delta"), hoja propia `PRODUCCION_PORTAL_REGISTRO`
(pestañas `APP_ORDENES` y `APP_EVENTOS`). ERP_PLANTA no se toca.

- **Descargar APK:** https://github.com/RicardoPl-deltaoil/app-produccion/releases/latest/download/produccion-delta-oil.apk

## Roles
| Rol (portal) | Qué hace en la app |
|---|---|
| `jefe_produccion`, `supervisor` | Monta órdenes y asigna envasadores. Ve bodega 21, programadas y en proceso. Acepta o devuelve el empaque alistado. Programa pausas. Reasigna o anula. |
| `almacenista` | Ve solo el material de empaque de cada orden. Marca lo entregado y toca **Enviar a aprobación**. |
| `envasado` | Ve sus órdenes. Inicia aunque falte material. Reporta pausas no programadas. Cierra y manda a calidad aunque no esté completa. |
| `calidad` | Aprueba total o parcial (ej. 10 hechas, 8 aprobadas). Lo aprobado queda para despachos (`plantaLiberadas`). |

`admin` y `control` actúan como jefe.

## Flujo
Orden: Programada → En proceso ⇄ Pausada → En calidad → Cerrada (Anulada solo si estaba Programada).
Empaque: Pendiente → Por aprobar → Listo (el jefe puede devolver a Pendiente).

## Carpetas
- `www/` app (index.html, app.js, logica.js, config.js).
- `portal/PlantaServidor.gs` servidor (archivo nuevo del Apps Script) + `portal/INSTALAR.md` (5 cambios chicos en archivos existentes).
- `test/` pruebas (`npm test`) y `servidor-simulado.cjs` para probar sin Google: `node test/servidor-simulado.cjs` → http://localhost:8787, clave `Prueba123`.

## Piloto 0.6.0 en dev

- Bodega 21 permite filtrar por saldo positivo, buscar por varias palabras o por código y preparar una orden con **+** cuando la referencia tiene fórmula. La hora corresponde al corte de SIIGO. El catálogo de fórmulas puede traer saldos anteriores.
- En Órdenes, toca un estado para filtrar. El reloj en proceso descuenta las pausas registradas. Durante una pausa se muestra solo su duración. En **Gestionar orden y ver detalles** están las acciones secundarias.
- El formulario se mantiene abierto al sincronizar. El aviso de cambios pendientes desaparece al recibir la respuesta del portal. Si cierras sesión, vuelve a entrar con la misma cuenta y rol para terminar los envíos. Si cambias de dispositivo o borras datos antes de enviar, el servidor no podrá recuperar esa cola.
- El servidor simulado escucha solo en 127.0.0.1. Sus cuentas y datos son ficticios. La APK de dev sí utiliza la API de Producción del portal y las órdenes de APP_ORDENES.
- Probar con `node --test test/*.test.cjs`. En Android comprobar actualización sobre 0.5.0 sin desinstalar, modo avión y recuperación de pendientes. La rama de pruebas no cambia la versión mínima de main.

## Publicar versión nueva
1. Subir `version` en `package.json` y `VERSION` en `www/config.js` (deben ser iguales; la compilación lo revisa).
2. Subir `apk` en `version.json`: los celulares quedan bloqueados hasta actualizar, igual que despachos.
3. Merge a `main`: GitHub Actions compila, firma y publica el Release.

Firma: secreto `ANDROID_KEYSTORE_B64` (Settings > Secrets and variables > Actions). La llave debe ser siempre la misma.
