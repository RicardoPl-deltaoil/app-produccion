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

## Versión 0.4.0 (modo prueba en /dev)
Reemplazar todo `PlantaServidor` con la versión nueva y, en **ProduccionServidor** · `prodDatos`, cambiar 3 líneas:
```
  var base=forzar?null:prodCacheGet_('prodDatos');
```
por
```
  var K=plantaDemo_()?'prodDatosApp':'prodDatos',base=forzar?null:prodCacheGet_(K);
```
Antes de `    prodRecortar_(hojas,now);` agregar:
```
    if(K==='prodDatosApp')plantaComoErp_(hojas); // /dev: órdenes de la app en vez de ERP_PLANTA (solo lectura de la app)
```
Y cambiar `    prodCachePut_('prodDatos',base,60);` por:
```
    if(K==='prodDatosApp')base.fuente='app';
    prodCachePut_(K,base,60);
```
Con eso, en /dev la pestaña Producción muestra las órdenes de la app como PROGRAMACION, PARADAS y REGISTRO_OPERARIOS. Las implementaciones publicadas siguen leyendo ERP_PLANTA. Para apagarlo en /dev: propiedad del script `PLANTA_DEMO = 0`.
