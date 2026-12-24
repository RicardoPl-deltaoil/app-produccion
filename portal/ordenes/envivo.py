#!/usr/bin/env python3
"""Pone en vivo Pedidos y órdenes en el portal publicado (versión 96).
Uso: python3 -I envivo.py <carpeta_origen> <carpeta_destino>
Origen: Index.html, OrdenesServidor.gs, SolicitudesServidor.gs y Ordenes.html exportados del editor.
Si alguno no es el de la versión 96, no se escribe nada."""
import sys, os, hashlib

src, dst = sys.argv[1], sys.argv[2]
aqui = os.path.dirname(os.path.abspath(__file__))
V96 = {
    'OrdenesServidor.gs': 'df6a90a7c9f37a96b7ab902b72e482911e7a6c6d8c2966ebf416f78eecd46a68',
    'SolicitudesServidor.gs': '109c786912115925245004d0b8b8ea5632881706f32963d22f20750905366401',
    'Ordenes.html': 'c277bf5fc265ce44bf8d1f96c7327c594b818ce603c879104111e500c6d947ad',
}
BLOQUE_V96 = '203300d6e341695844ecd9157a318671893c9cbe3115316b1fbfd9a1503101d5'
out = {}

def huella(s):
    return hashlib.sha256(s.encode('utf-8')).hexdigest()

def leer(n, carpeta=src):
    s = open(os.path.join(carpeta, n), encoding='utf-8', newline='').read()
    return s.replace('\r\n', '\n'), '\r\n' if '\r\n' in s else '\n'

def nuevo(n):
    p = os.path.join(aqui, n)
    return leer(n, aqui if os.path.exists(p) else os.path.join(aqui, '..'))[0]

# Los archivos propios se reemplazan enteros: el del editor tiene que ser el publicado.
for n, h in V96.items():
    s, nl = leer(n)
    if huella(s.rstrip('\n')) != h:
        sys.exit('%s del editor no es el de la versión 96: no se escribió nada. Revisar las diferencias.' % n)
    out[n] = (nuevo(n), nl)

# Index.html: solo el bloque de Pedidos y órdenes y tres enganches.
t, nl = leer('Index.html')

def rep(a, b):
    global t
    c = t.count(a)
    if c != 1:
        sys.exit('Index.html: se esperaba 1 coincidencia y hay %d de: %s' % (c, a[:80]))
    t = t.replace(a, b)

ini, fin = '<script>\n// Pedidos y órdenes (dentro de Producción)', '<section id="mod-usuarios"'
if t.count(ini) != 1 or t.count(fin) != 1 or t.index(ini) > t.index(fin) or huella(t[t.index(ini):t.index(fin)]) != BLOQUE_V96:
    sys.exit('Index.html: el bloque de Pedidos y órdenes no es el de la versión 96: no se escribió nada.')
rep(t[t.index(ini):t.index(fin)], nuevo('portal-envivo.html'))
rep("  window.apiRun=function(){\n",
    "  // Pedidos y órdenes: la pregunta liviana de cambios y la copia local cifrada que ya usa el portal.\n"
    "  window.apiSello=function(ok,mal){if(!token||!window.poInfo||!$('authOverlay').classList.contains('hidden'))return false;"
    "google.script.run.withSuccessHandler(ok).withFailureHandler(mal).ordVer(token);return true;};\n"
    "  window.poLocal={leer:function(k){return leerLocal(k,token);},guardar:function(k,v){return guardarLocal(k,v,token);}};\n"
    "  window.apiRun=function(){\n")
rep("  pidiendo=true;\n", "  pidiendo=true;\n  if(window.orPrecargar)window.orPrecargar();\n")
rep("window.pdReset=function(){if(window.orDesmontar)window.orDesmontar();",
    "window.pdReset=function(){if(window.orDesmontar)window.orDesmontar();if(window.orVigia)window.orVigia.reiniciar();")
out['Index.html'] = (t, nl)

os.makedirs(dst, exist_ok=True)
for n, (s, nl) in out.items():
    open(os.path.join(dst, n), 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print('cambiado', n)
