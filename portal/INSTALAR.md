# Instalar el servidor en el Apps Script del portal

1. Crear archivo de script **PlantaServidor** (al final de la lista) y pegar `PlantaServidor.gs`.
2. Cambios en archivos existentes (una línea cada uno):

**PortalConfig** · en `PORTAL_ROLE_TABLE_`, antes de `{id:'viewer'`, agregar:
```
{id:'jefe_produccion',label:'Jefe de producción',emails:[],modules:['produccion'],permissions:['read','write']},{id:'supervisor',label:'Supervisor de producción',emails:[],modules:['produccion'],permissions:['read','write']},{id:'almacenista',label:'Almacenista',emails:[],modules:['produccion'],permissions:['read','write']},{id:'envasado',label:'Envasado',emails:[],modules:['produccion'],permissions:['read','write']},{id:'calidad',label:'Calidad',emails:[],modules:['produccion'],permissions:['read','write']},
```
**Código** · en `userModules_`, después de `if(rec.role==='conductor')return ['despachos'];` agregar:
```
if(PLANTA_ROLES_[rec.role])return ['produccion'];
```
**Código** · en `rpc`, después de la línea del conductor (`CONDUCTOR_FUNCS_`) agregar:
```
    if(PLANTA_ROLES_[CURRENT_ROLE_]&&!PLANTA_API_FUNCS_[fn]&&!PLANTA_PORTAL_FUNCS_[fn]&&!(PLANTA_JEFES_[CURRENT_ROLE_]&&/^prod/.test(fn)))throw new Error('MODULO_NO_ASIGNADO: función no disponible para tu rol.');
```
**DespachosServidor** · en `doPost`, antes de `var a=String(req.a||'');` agregar:
```
    if(req.app==='produccion'){out={ok:true,data:plantaDoPost_(req)};return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);}
```
**ProduccionServidor** · `PROD_ROLES_` agrega `'jefe_produccion','supervisor'` (pueden ver la pestaña Producción del portal).

3. Desde el editor ejecutar `adminProbarAppPlanta`: crea los usuarios de prueba, recorre el flujo por la misma entrada de la APK, borra la orden de prueba y deja en el Registro las claves temporales.
4. La APK necesita una implementación `/exec` en `www/config.js` → `API_URL`. La app de despachos no cambia: solo las llamadas con `app:'produccion'` van al servidor nuevo.

## Versión 0.4.0 (modo prueba con ?fuente=app)
Archivos completos ya cambiados: `PlantaServidor`, y 4 cambios chicos (ver `portal/cambios-0.4.0/` en el repo):
- **Código** · `doGet`: pasa `pdApp` al template de Index cuando la URL trae `?fuente=app`.
- **Index** · define `window.PD_FUENTE`, muestra la franja "MODO PRUEBA" y manda `fuente` en la primera lectura de Producción.
- **Produccion** · `cargar()` manda `fuente` en cada lectura.
- **ProduccionServidor** · `prodDatos` usa caché aparte y `plantaComoErp_(hojas)` cuando `fuente==='app'`.

Uso: abrir el portal /dev con `?fuente=app` al final. Sin el parámetro todo sigue leyendo ERP_PLANTA. Nada escribe en ERP_PLANTA.
