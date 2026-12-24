#!/usr/bin/env python3
"""Mete Pedidos y órdenes dentro de Producción en una copia del portal que ya tiene Solicitudes (versión 94).
Uso: python3 -I integrar.py <carpeta_origen> <carpeta_destino>
Origen: PortalConfig.gs, Código.gs, Index.html y Produccion.html exportados del editor.
Cada reemplazo exige una sola coincidencia; si el portal cambió, falla sin escribir nada."""
import sys, os

src, dst = sys.argv[1], sys.argv[2]
out = {}

def leer(n):
    if n not in out:
        s = open(os.path.join(src, n), encoding='utf-8', newline='').read()
        out[n] = [s.replace('\r\n', '\n'), '\r\n' if '\r\n' in s else '\n']
    return out[n]

def rep(n, a, b):
    f = leer(n)
    c = f[0].count(a)
    if c != 1:
        sys.exit('%s: se esperaba 1 coincidencia y hay %d de: %s' % (n, c, a[:80]))
    f[0] = f[0].replace(a, b)

# Solicitudes deja de ser un módulo aparte: pasa a Producción.
rep('PortalConfig.gs', ",{id:'solicitudes',nombre:'Solicitudes',desc:'Solicitudes de pedidos a producción.'}", "")
rep('PortalConfig.gs', "modules:['cartera','despachos','produccion','solicitudes'],permissions:['read','write','delete','admin']",
    "modules:['cartera','despachos','produccion'],permissions:['read','write','delete','admin']")
rep('PortalConfig.gs', "emails:[],modules:['solicitudes'],permissions:['read','write']}", "emails:[],modules:['produccion'],permissions:['read','write']}")

# Permisos
rep('Código.gs', "if(rec.role==='aux_facturacion')return ['solicitudes'];if(rec.role==='jefe_produccion')return ['produccion','solicitudes'];",
    "if(rec.role==='aux_facturacion')return ['produccion'];")
rep('Código.gs', "function portalInfo_(user,role,mods){",
    "function portalInfo_(user,role,mods){return ordPortalInfo_(role,mods,portalInfoBase_(user,role,mods),MODULES_);}\nfunction portalInfoBase_(user,role,mods){")
rep('Código.gs', "&&!(SOL_FUNCS_[fn]&&SOL_DECIDEN_[CURRENT_ROLE_])&&",
    "&&!(SOL_FUNCS_[fn]&&SOL_DECIDEN_[CURRENT_ROLE_])&&!(ORD_FUNCS_[fn]&&ORD_VEN_[CURRENT_ROLE_])&&")
rep('Código.gs', "// Pantalla de la pestaña Solicitudes (archivo Solicitudes.html).\n"
    "function solUi(){solRol_();return HtmlService.createHtmlOutputFromFile('Solicitudes').getContent();}\n", "")
rep('Código.gs', "RPC_FUNCS_.solUi=1;RPC_MODULE_.solUi='solicitudes';\n", "")

# Menú y carga de la pantalla
rep('Index.html', ",solicitudes:'Solicitudes de pedidos a producción'", "")
ini = '<section id="mod-solicitudes" class="mod-panel"></section>'
fin = '<section id="mod-usuarios" class="mod-panel">'
t = leer('Index.html')[0]
if t.count(ini) != 1 or t.count(fin) != 1 or t.index(ini) > t.index(fin) or '.solUi();' not in t[t.index(ini):t.index(fin)]:
    sys.exit('Index.html: no está el bloque de Solicitudes como se esperaba')
rep('Index.html', t[t.index(ini):t.index(fin)], '''<script>
// Pedidos y órdenes (dentro de Producción): la pantalla es el archivo Ordenes.html y se monta donde se la pida.
(function(){var nodo=null,turno=0;
window.orDesmontar=function(){nodo=null;turno++;if(window.orTimer){clearInterval(window.orTimer);window.orTimer=null;}window.orCargar=null;};
window.orMontar=function(destino){
  if(nodo===destino){if(window.orCargar)window.orCargar();return;}
  window.orDesmontar();nodo=destino;var t=turno;
  destino.innerHTML='<div class="panel">Cargando pedidos y órdenes…</div>';
  window.apiRun().withSuccessHandler(function(html){if(t!==turno)return;destino.innerHTML=html;
    [].slice.call(destino.querySelectorAll('script')).forEach(function(o){var n=document.createElement('script');n.textContent=o.textContent;o.parentNode.replaceChild(n,o);});})
  .withFailureHandler(function(e){if(t!==turno)return;nodo=null;destino.innerHTML='<div class="panel">No se pudieron cargar los pedidos y órdenes. Recarga la página.</div>';}).ordUi();
};})();
</script>
''')
rep('Index.html', "if(listo||pidiendo||document.body.getAttribute('data-mod')!=='produccion'||!window.apiRun)return;\n",
    "if(listo||pidiendo||document.body.getAttribute('data-mod')!=='produccion'||!window.apiRun)return;\n"
    "  // Auxiliar y jefe de despachos: solo Pedidos y órdenes, sin los datos del resto de Producción.\n"
    "  if(window.poInfo&&window.poInfo.soloPedidos){listo=true;window.orMontar(document.getElementById('mod-produccion'));return;}\n")
rep('Index.html', "window.pdReset=function(){", "window.pdReset=function(){if(window.orDesmontar)window.orDesmontar();")

# Pestaña dentro de Producción
rep('Produccion.html', '<span class="ds-pill" id="pdPillDq"></span></button>\n',
    '<span class="ds-pill" id="pdPillDq"></span></button>\n    <button type="button" role="tab" data-pt="ped" aria-selected="false"><i data-ic="list"></i>Pedidos y órdenes</button>\n')
rep('Produccion.html', '<div class="pd-tab" id="pd-vivo" role="tabpanel">',
    '<div class="pd-tab" id="pd-ped" role="tabpanel" hidden></div>\n\n  <div class="pd-tab" id="pd-vivo" role="tabpanel">')
rep('Produccion.html', "  function pintar(){\n    if(!S.M)return;\n",
    "  function pintar(){\n"
    "    // Pedidos y órdenes tiene su propia carga: se muestra aunque los datos de esta pantalla no hayan llegado.\n"
    "    var ped=S.tab==='ped';$('.pd-top').hidden=ped;\n"
    "    if(ped){marcarNav();$$('.pd-tab').forEach(function(p){p.hidden=p.id!=='pd-ped';});if(window.orMontar)window.orMontar($('#pd-ped'));return;}\n"
    "    if(!S.M)return;\n")
rep('Produccion.html', "  cargar(false);\n})();", "  if(S.tab==='ped')pintar();\n  cargar(false);\n})();")

os.makedirs(dst, exist_ok=True)
for n, (s, nl) in out.items():
    open(os.path.join(dst, n), 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print('cambiado', n)
