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
1. Subir `version` en `package.json` y `VERSION` en `www/config.js` (deben ser iguales; la compilación lo revisa). **No** tocar `version.json`.
2. Merge a `main`: GitHub Actions compila, firma y publica el Release `vX.Y.Z`. Un Release que ya tiene APK no se reemplaza.
3. Activar (paso aparte, cuando el Release ya está): Actions > **Activar actualización** > Run workflow, versión `X.Y.Z`
   (opcional `minima` para obligar). El flujo baja el APK publicado, revisa paquete, `versionName`, `versionCode` mayor,
   firma igual a la versión anunciada antes y que `releases/latest` sea ese mismo APK, y solo entonces escribe
   `main/version.json` (`apk`, `url` exacta, `canal: estable`, `apkUrl`, `versionCode`, `sha256`).

Qué ve cada celular al activar:
- 0.5.0 y 0.6.0: su aviso de siempre (leen `apk` y la `url` exacta de `releases/latest`) y descargan a mano.
- 0.6.1 o más: al abrir, al volver a la app y al volver internet revisa `version.json`; baja el APK de `apkUrl` en
  segundo plano (reintenta con espera creciente) y la app nativa revisa paquete, firma contra la instalada, versión mayor
  y `sha256`. Muestra una barra "Versión lista · Instalar" que no bloquea; sin internet no pasa nada.
- Instalación sin toque (Android 12+): con PackageInstaller y `USER_ACTION_NOT_REQUIRED`, solo si el usuario ya dio el
  permiso "Instalar apps de esta fuente", no hay formulario abierto ni pendientes por enviar, y la app está en segundo
  plano (o sin tocar 5 min). Android solo la deja sin toque si esta app fue la que instaló la versión actual; la
  primera vez (instalada desde el navegador) Android pide confirmar y la barra queda con "Instalar". El permiso de
  fuente solo se pide cuando el usuario toca Instalar. Siempre queda "Descargar a mano".
- Lo pendiente (bandeja por enviar) vive en el almacenamiento de la app y se conserva al actualizar.

Archivos nativos: `android-nativo/ActualizadorPlugin.java` se copia al proyecto que genera `npx cap add android` con
`node scripts/integrar-android.cjs android` (registra el plugin y añade `REQUEST_INSTALL_PACKAGES` y
`UPDATE_PACKAGES_WITHOUT_USER_ACTION`). La compilación falla si no puede integrarlo.

Firma: secreto `ANDROID_KEYSTORE_B64` (Settings > Secrets and variables > Actions). La llave debe ser siempre la misma.
