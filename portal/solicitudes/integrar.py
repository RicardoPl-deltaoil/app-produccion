#!/usr/bin/env python3
"""Aplica las solicitudes de pedidos a una copia de los archivos del portal.
Uso: python3 -I integrar.py <carpeta_origen> <carpeta_destino>
Cada reemplazo exige una sola coincidencia; si el portal cambió, falla sin escribir nada."""
import sys, os

src, dst = sys.argv[1], sys.argv[2]
out = {}

def leer(n):
    if n not in out:
        s = open(os.path.join(src, n), encoding='utf-8', newline='').read()
        out[n] = [s.replace('\r\n', '\n'), '\r\n' if '\r\n' in s else '\n']
    return out[n]

def rep(n, a, b, veces=1):
    f = leer(n)
    c = f[0].count(a)
    if c != veces:
        sys.exit('%s: se esperaban %d coincidencias y hay %d de: %s' % (n, veces, c, a[:80]))
    f[0] = f[0].replace(a, b)

# Módulo y roles
rep('PortalConfig.gs', "{id:'produccion',nombre:'Producción',desc:'Control de producción.'}",
    "{id:'produccion',nombre:'Producción',desc:'Control de producción.'},{id:'solicitudes',nombre:'Solicitudes',desc:'Solicitudes de pedidos a producción.'}")
rep('PortalConfig.gs', "modules:['cartera','despachos','produccion'],permissions:['read','write','delete','admin']",
    "modules:['cartera','despachos','produccion','solicitudes'],permissions:['read','write','delete','admin']")
rep('PortalConfig.gs', "{id:'viewer',", "{id:'aux_facturacion',label:'Auxiliar de facturación',emails:[],modules:['solicitudes'],permissions:['read','write']},{id:'viewer',")

# Permisos
rep('Código.gs', "if(PLANTA_ROLES_[rec.role])return ['produccion'];",
    "if(rec.role==='aux_facturacion')return ['solicitudes'];if(rec.role==='jefe_produccion')return ['produccion','solicitudes'];if(PLANTA_ROLES_[rec.role])return ['produccion'];")
rep('Código.gs', "    if(PLANTA_ROLES_[CURRENT_ROLE_]&&!PLANTA_API_FUNCS_[fn]&&!PLANTA_PORTAL_FUNCS_[fn]&&",
    "    if(CURRENT_ROLE_==='aux_facturacion'&&!SOL_AUX_FUNCS_[fn])throw new Error('MODULO_NO_ASIGNADO: función no disponible para tu rol.');\n"
    "    if(PLANTA_ROLES_[CURRENT_ROLE_]&&!PLANTA_API_FUNCS_[fn]&&!PLANTA_PORTAL_FUNCS_[fn]&&!(SOL_FUNCS_[fn]&&SOL_DECIDEN_[CURRENT_ROLE_])&&")
rep('Código.gs', "function userRow_(u,r){",
    "// Pantalla de la pestaña Solicitudes (archivo Solicitudes.html).\n"
    "function solUi(){solRol_();return HtmlService.createHtmlOutputFromFile('Solicitudes').getContent();}\n"
    "function userRow_(u,r){")
rep('Código.gs', "RPC_FUNCS_.getPlataformaInfo=1;", "RPC_FUNCS_.solUi=1;RPC_MODULE_.solUi='solicitudes';\nRPC_FUNCS_.getPlataformaInfo=1;")

# Interfaz
rep('PortalEstilos.html', 'body[data-mod="produccion"] #mod-produccion', 'body[data-mod="produccion"] #mod-produccion,body[data-mod="solicitudes"] #mod-solicitudes')
rep('Index.html', "produccion:'Producción · control de producción'", "produccion:'Producción · control de producción',solicitudes:'Solicitudes de pedidos a producción'")
rep('Index.html', "ROLES=['admin','control','analyst','gerencia','despachos','conductor']",
    "ROLES=['admin','control','analyst','gerencia','despachos','conductor','jefe_produccion','supervisor','almacenista','envasado','calidad','aux_facturacion']")
rep('Index.html', '<section id="mod-usuarios" class="mod-panel">',
    '''<section id="mod-solicitudes" class="mod-panel"></section>
<script>
// Solicitudes de pedidos: la pantalla se carga al abrir el módulo y se vacía al cerrar sesión.
(function(){var listo=false,pidiendo=false,turno=0;
function cargar(){
  var s=document.getElementById('mod-solicitudes');
  if(!window.poInfo){if(listo||pidiendo){listo=false;pidiendo=false;turno++;s.innerHTML='';if(window.soTimer)clearInterval(window.soTimer);}return;}
  if(document.body.getAttribute('data-mod')!=='solicitudes'||!window.apiRun)return;
  if(listo){if(window.soCargar)window.soCargar();return;}
  if(pidiendo)return;pidiendo=true;var t=++turno;
  s.innerHTML='<div class="panel">Cargando solicitudes…</div>';
  window.apiRun().withSuccessHandler(function(html){if(t!==turno)return;pidiendo=false;listo=true;s.innerHTML=html;
    [].slice.call(s.querySelectorAll('script')).forEach(function(o){var n=document.createElement('script');n.textContent=o.textContent;o.parentNode.replaceChild(n,o);});})
  .withFailureHandler(function(e){if(t!==turno)return;pidiendo=false;s.innerHTML='<div class="panel">No se pudieron cargar las solicitudes.</div>';}).solUi();
}
new MutationObserver(cargar).observe(document.body,{attributes:true,attributeFilter:['data-mod']});setTimeout(cargar,0);})();
</script>
<section id="mod-usuarios" class="mod-panel">''')

os.makedirs(dst, exist_ok=True)
for n, (s, nl) in out.items():
    open(os.path.join(dst, n), 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print('cambiado', n)
