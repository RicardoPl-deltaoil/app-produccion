#!/usr/bin/env python3
"""Agrega la pestaña Órdenes a una copia de los archivos del portal (ya con Solicitudes).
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

def rep(n, a, b):
    f = leer(n)
    c = f[0].count(a)
    if c != 1:
        sys.exit('%s: se esperaba 1 coincidencia y hay %d de: %s' % (n, c, a[:80]))
    f[0] = f[0].replace(a, b)

# Módulo
rep('PortalConfig.gs', "{id:'solicitudes',nombre:'Solicitudes',desc:'Solicitudes de pedidos a producción.'}",
    "{id:'solicitudes',nombre:'Solicitudes',desc:'Solicitudes de pedidos a producción.'},{id:'ordenes',nombre:'Órdenes',desc:'Órdenes de envasado activas y cierre con O2.'}")

# Permisos
rep('Código.gs', "function userModules_(rec){",
    "function userModules_(rec){return ordModulos_(rec,userModulesBase_(rec));}\nfunction userModulesBase_(rec){")
rep('Código.gs', "&&!(SOL_FUNCS_[fn]&&SOL_DECIDEN_[CURRENT_ROLE_])&&",
    "&&!(SOL_FUNCS_[fn]&&SOL_DECIDEN_[CURRENT_ROLE_])&&!(ORD_FUNCS_[fn]&&ORD_VEN_[CURRENT_ROLE_])&&")
rep('Código.gs', "RPC_FUNCS_.getPlataformaInfo=1;", "RPC_FUNCS_.ordUi=1;RPC_MODULE_.ordUi='ordenes';\nRPC_FUNCS_.getPlataformaInfo=1;")

# Interfaz
rep('PortalEstilos.html', 'body[data-mod="solicitudes"] #mod-solicitudes', 'body[data-mod="solicitudes"] #mod-solicitudes,body[data-mod="ordenes"] #mod-ordenes')
rep('Index.html', "solicitudes:'Solicitudes de pedidos a producción'", "solicitudes:'Solicitudes de pedidos a producción',ordenes:'Órdenes de envasado · en qué etapa va cada una'")
rep('Index.html', '<section id="mod-solicitudes" class="mod-panel"></section>',
    '''<section id="mod-ordenes" class="mod-panel"></section>
<script>
// Órdenes de envasado: la pantalla se carga al abrir el módulo y se vacía al cerrar sesión.
(function(){var listo=false,pidiendo=false,turno=0;
function cargar(){
  var s=document.getElementById('mod-ordenes');
  if(!window.poInfo){if(listo||pidiendo){listo=false;pidiendo=false;turno++;s.innerHTML='';if(window.orTimer)clearInterval(window.orTimer);}return;}
  if(document.body.getAttribute('data-mod')!=='ordenes'||!window.apiRun)return;
  if(listo){if(window.orCargar)window.orCargar();return;}
  if(pidiendo)return;pidiendo=true;var t=++turno;
  s.innerHTML='<div class="panel">Cargando órdenes…</div>';
  window.apiRun().withSuccessHandler(function(html){if(t!==turno)return;pidiendo=false;listo=true;s.innerHTML=html;
    [].slice.call(s.querySelectorAll('script')).forEach(function(o){var n=document.createElement('script');n.textContent=o.textContent;o.parentNode.replaceChild(n,o);});})
  .withFailureHandler(function(e){if(t!==turno)return;pidiendo=false;s.innerHTML='<div class="panel">No se pudieron cargar las órdenes.</div>';}).ordUi();
}
new MutationObserver(cargar).observe(document.body,{attributes:true,attributeFilter:['data-mod']});setTimeout(cargar,0);})();
</script>
<section id="mod-solicitudes" class="mod-panel"></section>''')

os.makedirs(dst, exist_ok=True)
for n, (s, nl) in out.items():
    open(os.path.join(dst, n), 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print('cambiado', n)
