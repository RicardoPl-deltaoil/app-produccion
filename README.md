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
Orden: Programada → En proceso ⇄ Pausada → En calidad → Por O2 → Cerrada (Anulada solo si estaba Programada).
Después de calidad, jefe o supervisor revisan el dictamen y escriben la **O2** (orden subida a SIIGO). Sin O2 la orden no se cierra.
Empaque: Pendiente → Por aprobar → Listo (el jefe puede devolver a Pendiente).

## Carpetas
- `www/` app (index.html, app.js, logica.js, config.js).
- `portal/PlantaServidor.gs` servidor (archivo nuevo del Apps Script) + `portal/INSTALAR.md` (5 cambios chicos en archivos existentes).
- `test/` pruebas (`npm test`) y `servidor-simulado.cjs` para probar sin Google: `node test/servidor-simulado.cjs` → http://localhost:8787, clave `Prueba123`.

## Publicar versión nueva
1. Subir `version` en `package.json` y `VERSION` en `www/config.js` (deben ser iguales; la compilación lo revisa).
2. Subir `apk` en `version.json`: los celulares quedan bloqueados hasta actualizar, igual que despachos.
3. Merge a `main`: GitHub Actions compila, firma y publica el Release.

Firma (solo `main` y `dev`): secretos `ANDROID_SIGNING_STORE_B64` (almacén `.jks` en base64) y `ANDROID_SIGNING_PASSWORD`
(la misma clave para almacén y llave), alias `produccion`. La llave debe ser siempre la misma.
- `compilar` (todas las ramas) no ve secretos y deja `produccion-sin-firma.apk`.
- `firmar` no baja ni ejecuta código del repo: firma el APK compilado en una carpeta temporal privada que se borra
  siempre, y exige un solo firmante con la huella SHA-256 `f596e418…0eab4784` del certificado de Producción. Si falta
  un secreto o la huella no coincide, falla y no entrega nada.
- `publicar` (solo `main`) crea el Release `vX.Y.Z` si no existe. Nunca reemplaza ni republica un Release o APK que ya
  existe, y no toca `version.json` (no activa versiones).
- El secreto viejo `ANDROID_KEYSTORE_B64` ya no se usa.
