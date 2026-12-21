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
2. Merge a `main`: GitHub Actions compila, firma y publica el Release `vX.Y.Z`. Un Release que ya existe no se reemplaza
   (el reintento sigue a la activación). Antes de crearlo como `latest` exige `X.Y.Z` estable y mayor que el `latest`
   actual y que lo anunciado en `main/version.json`; si no, no publica.
3. Se activa sola: al terminar `publicar`, el trabajo `activar` llama a `activar-actualizacion.yml`, que baja el APK
   publicado y revisa que el Release sea estable y el `latest`, un solo firmante con la huella fija de Producción,
   paquete, `versionName`, `versionCode` mayor que el anunciado y el mismo sha256 que `releases/latest`. Solo entonces
   escribe `main/version.json` (`apk`, `url` exacta, `canal: estable`, `apkUrl`, `versionCode`, `sha256`).
   - Nunca retrocede. Si esa versión ya está anunciada con el mismo APK, no hace nada.
   - Si `releases/latest` todavía da el APK anterior (caché), reintenta 10 veces cada 30 s.
   - Escribe con el sha del archivo que leyó: si otro cambio llegó antes, falla sin pisarlo.
   - No baja ni ejecuta código del repo y usa build-tools 35.0.0 fijo.
   - dev, ramas, betas (prerelease) y borradores nunca se activan.
   - Reintento: vuelve a correr el flujo de `main`, o Actions > **Activar actualización** > Run workflow en `main`
     con la versión (ahí también se puede poner `minima` para obligar).

Qué ve cada celular al activar:
- 0.5.0 y 0.6.0: su aviso de siempre (leen `apk` y la `url` exacta de `releases/latest`) y descargan a mano.
- 0.6.1 o más: al abrir, al volver a la app y al volver internet revisa `version.json`; baja el APK de `apkUrl` en
  segundo plano (reintenta con espera creciente) y la app nativa revisa paquete, firma contra la instalada, versión mayor
  y `sha256`. Muestra una barra "Versión lista · Instalar" que no bloquea; sin internet no pasa nada.
- Habilitar antes de que haya otra versión: en la pantalla de ingreso y al pie de la lista de órdenes, junto a
  "Versión 0.6.1", sale **Activar actualización automática**. Solo al tocarlo se abre el ajuste de Android
  "Instalar apps de esta fuente". Al volver dice **Actualización habilitada · Android puede pedir confirmación**,
  o **Falta confirmar en Ajustes** si no se activó. Android decide en cada equipo si pide confirmar.
- Instalación sin toque (Android 12+): PackageInstaller con `USER_ACTION_NOT_REQUIRED`. Solo con el permiso ya dado,
  APK validado (paquete, firma, versión mayor, sha256), sin edición (crear orden, cambio de contraseña, ingreso,
  formulario o campo con teclado), sin ventana abierta, sin pendientes por enviar, sin envío en curso y con la app en
  segundo plano. La barra no se muestra encima de esas pantallas ni del teclado; la descarga sigue igual. Un intento por versión cada vez que se abre la app; si Android pide
  confirmar (`STATUS_PENDING_USER_ACTION`) o el usuario cancela, no se repite solo: queda la barra con **Instalar**,
  que abre el diálogo normal de Android de esa misma versión (o el instalador normal). En Android 11 o menos nunca
  intenta sin toque. **Luego** pospone esa versión 12 h (no se instala sola en ese tiempo), salvo versión `minima`.
  Siempre queda "Descargar a mano".
- Lo pendiente (bandeja por enviar) vive en el almacenamiento de la app y se conserva al actualizar.

Archivos nativos: `android-nativo/ActualizadorPlugin.java` se copia al proyecto que genera `npx cap add android` con
`node scripts/integrar-android.cjs android` (registra el plugin y añade `REQUEST_INSTALL_PACKAGES` y
`UPDATE_PACKAGES_WITHOUT_USER_ACTION`). La compilación falla si no puede integrarlo.

Firma (solo `main` y `dev`): secretos `ANDROID_SIGNING_STORE_B64` (almacén `.jks` en base64) y `ANDROID_SIGNING_PASSWORD`
(la misma clave para almacén y llave), alias `produccion`. La llave debe ser siempre la misma.
- `compilar` (todas las ramas) no ve secretos y deja `produccion-sin-firma.apk`.
- `firmar` no baja ni ejecuta código del repo: firma el APK compilado en una carpeta temporal privada que se borra
  siempre, y exige un solo firmante con la huella SHA-256 `f596e418…0eab4784` del certificado de Producción. Si falta
  un secreto o la huella no coincide, falla y no entrega nada.
- `publicar` (solo `main`) crea el Release `vX.Y.Z` si no existe. Nunca reemplaza ni republica un Release o APK que ya
  existe, y no toca `version.json` (no activa versiones).
- El secreto viejo `ANDROID_KEYSTORE_B64` ya no se usa.
