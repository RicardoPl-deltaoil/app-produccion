#!/usr/bin/env python3
"""Agrega "Montar órdenes" al código actual del editor del portal.
Uso: python3 -I integrar.py <carpeta_con_lo_exportado_del_editor> <carpeta_destino>
Cambia una línea de SolicitudesServidor.gs y la función ordUi de OrdenesServidor.gs, y agrega MontarServidor.gs y
Montar.html. Si algo no está como se espera, no escribe nada."""
import sys, os

src, dst = sys.argv[1], sys.argv[2]
aqui = os.path.dirname(os.path.abspath(__file__))

CAMBIOS = {
    'SolicitudesServidor.gs': (
        "var SOL_FUNCS_={solCrear:1,solAnular:1,solProgramar:1,solRechazar:1,solCruzar:1,solDescruzar:1};\n",
        "var SOL_FUNCS_={solCrear:1,solAnular:1,solProgramar:1,solRechazar:1,solCruzar:1,solDescruzar:1,\n"
        "  monInicio:1,monRevisar:1,monMontar:1,monQuitar:1,monDeshacer:1}; // mon*: montar órdenes (MontarServidor.gs)\n"),
    'OrdenesServidor.gs': (
        "function ordUi(){ordRol_();return HtmlService.createHtmlOutputFromFile('Ordenes').getContent();}\n",
        "function ordUi(){\n"
        "  var html=HtmlService.createHtmlOutputFromFile('Ordenes').getContent();\n"
        "  // Quien programa también monta órdenes (archivo Montar.html).\n"
        "  if(SOL_DECIDEN_[ordRol_()])html+=HtmlService.createHtmlOutputFromFile('Montar').getContent();\n"
        "  return html;\n"
        "}\n"),
}
NUEVOS = ['MontarServidor.gs', 'Montar.html']


def leer(ruta):
    s = open(ruta, encoding='utf-8', newline='').read()
    return s.replace('\r\n', '\n'), '\r\n' if '\r\n' in s else '\n'


def nuestro(n):
    p = os.path.join(aqui, n)
    return leer(p if os.path.exists(p) else os.path.join(aqui, '..', n))[0]


salida = {}
for n, (antes, despues) in CAMBIOS.items():
    s, nl = leer(os.path.join(src, n))
    if s.count(antes) != 1:
        sys.exit('%s: no está la línea esperada (o ya se cambió). No se escribió nada.' % n)
    salida[n] = (s.replace(antes, despues), nl)
for n in NUEVOS:
    t = nuestro(n)
    p = os.path.join(src, n)
    if os.path.exists(p) and leer(p)[0].rstrip('\n') != t.rstrip('\n'):
        sys.exit('%s ya existe en el editor con otro contenido. No se escribió nada: comparar antes.' % n)
    salida[n] = (t, '\n')

os.makedirs(dst, exist_ok=True)
for n, (s, nl) in salida.items():
    open(os.path.join(dst, n), 'w', encoding='utf-8', newline='').write(s.replace('\n', nl))
    print(('agregado ' if n in NUEVOS else 'cambiado ') + n)
