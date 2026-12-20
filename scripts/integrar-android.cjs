#!/usr/bin/env node
// Integra el actualizador nativo en el proyecto Android que genera `npx cap add android`.
// Uso: node scripts/integrar-android.cjs [carpeta-android]   (por defecto ./android)
// Es idempotente y falla (código 1) si no encuentra lo que debe cambiar.
'use strict';
const fs = require('fs');
const path = require('path');

const PERMISOS = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION',
];

function buscar(dir, nombre) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = buscar(p, nombre); if (r) return r; }
    else if (e.name === nombre) return p;
  }
  return null;
}

function parcharActividad(src) {
  if (src.includes('registerPlugin(ActualizadorPlugin.class)')) return src;
  if (/super\.onCreate\(/.test(src)) {
    return src.replace(/(\n([ \t]*))super\.onCreate\(/, '$1registerPlugin(ActualizadorPlugin.class);$1super.onCreate(');
  }
  const m = src.match(/class\s+MainActivity\s+extends\s+BridgeActivity\s*\{/);
  if (!m) throw new Error('MainActivity no extiende BridgeActivity');
  let s = src;
  if (!/import android\.os\.Bundle;/.test(s)) s = s.replace(/(package [^;]+;\s*\n)/, '$1\nimport android.os.Bundle;\n');
  return s.replace(/class\s+MainActivity\s+extends\s+BridgeActivity\s*\{/,
    m[0] + '\n    @Override\n    protected void onCreate(Bundle savedInstanceState) {\n        registerPlugin(ActualizadorPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n');
}

function parcharManifiesto(xml) {
  let s = xml;
  for (const p of PERMISOS) {
    if (s.includes('"' + p + '"')) continue;
    if (!s.includes('</manifest>')) throw new Error('AndroidManifest.xml sin </manifest>');
    s = s.replace('</manifest>', '    <uses-permission android:name="' + p + '" />\n</manifest>');
  }
  if (!/androidx\.core\.content\.FileProvider/.test(s) || !/\$\{applicationId\}\.fileprovider/.test(s)) {
    throw new Error('Falta el FileProvider ${applicationId}.fileprovider en el manifiesto');
  }
  return s;
}

function parcharRutas(xml) {
  if (/<cache-path\b[^>]*path="\."/.test(xml)) return xml;
  if (!xml.includes('</paths>')) throw new Error('file_paths.xml sin </paths>');
  return xml.replace('</paths>', '    <cache-path name="actualizacion" path="." />\n</paths>');
}

function integrar(android) {
  const main = path.join(android, 'app', 'src', 'main');
  const act = buscar(path.join(main, 'java'), 'MainActivity.java');
  if (!act) throw new Error('No se encontró MainActivity.java en ' + main);
  const fuente = fs.readFileSync(act, 'utf8');
  const pkg = (fuente.match(/^\s*package\s+([\w.]+)\s*;/m) || [])[1];
  if (!pkg) throw new Error('MainActivity sin package');
  const plugin = fs.readFileSync(path.join(__dirname, '..', 'android-nativo', 'ActualizadorPlugin.java'), 'utf8')
    .replace(/^package\s+[\w.]+\s*;/m, 'package ' + pkg + ';');
  fs.writeFileSync(path.join(path.dirname(act), 'ActualizadorPlugin.java'), plugin);
  fs.writeFileSync(act, parcharActividad(fuente));
  const man = path.join(main, 'AndroidManifest.xml');
  fs.writeFileSync(man, parcharManifiesto(fs.readFileSync(man, 'utf8')));
  const rutas = path.join(main, 'res', 'xml', 'file_paths.xml');
  if (!fs.existsSync(rutas)) throw new Error('Falta res/xml/file_paths.xml');
  fs.writeFileSync(rutas, parcharRutas(fs.readFileSync(rutas, 'utf8')));
  // Verificación final: si algo no quedó, la compilación no debe seguir.
  const a = fs.readFileSync(act, 'utf8');
  const i = a.indexOf('registerPlugin(ActualizadorPlugin.class)'), j = a.indexOf('super.onCreate(');
  if (i < 0 || j < 0 || i > j) throw new Error('registerPlugin no quedó antes de super.onCreate');
  return { actividad: act, paquete: pkg };
}

module.exports = { integrar, parcharActividad, parcharManifiesto, parcharRutas, PERMISOS };

if (require.main === module) {
  try {
    const r = integrar(path.resolve(process.argv[2] || 'android'));
    console.log('Actualizador integrado en', r.paquete);
  } catch (e) {
    console.error('::error::' + e.message);
    process.exit(1);
  }
}
