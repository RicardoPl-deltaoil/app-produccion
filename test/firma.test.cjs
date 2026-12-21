// Reglas de seguridad de la firma en .github/workflows/android.yml (sin valores reales).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const wf=fs.readFileSync(path.join(__dirname,'..','.github','workflows','android.yml'),'utf8');
const trabajo=n=>{const i=wf.indexOf('\n  '+n+':\n');assert.ok(i>0,'falta el trabajo '+n);const r=wf.slice(i+1);const j=r.slice(1).search(/\n  [a-z][\w-]*:\n/);return j<0?r:r.slice(0,j+1);};
test('sin claves escritas: solo secretos y por variable de entorno',()=>{
  assert.doesNotMatch(wf,/pass:[^\s]/,'nada de --ks-pass pass:VALOR');
  assert.doesNotMatch(wf,/ANDROID_KEYSTORE_B64/,'el secreto viejo ya no se usa');
  assert.match(wf,/--ks-pass env:ANDROID_SIGNING_PASSWORD --key-pass env:ANDROID_SIGNING_PASSWORD/);
  assert.match(wf,/--ks-key-alias produccion/);
  const usos=wf.match(/secrets\.[A-Z0-9_]+/g)||[];
  assert.deepEqual([...new Set(usos)].sort(),['secrets.ANDROID_SIGNING_PASSWORD','secrets.ANDROID_SIGNING_STORE_B64']);
  assert.doesNotMatch(wf,/echo[^\n]*\$(STORE_B64|ANDROID_SIGNING_PASSWORD)/,'no se imprimen');
});
test('compilar no ve secretos ni puede escribir',()=>{
  const c=trabajo('compilar');
  assert.doesNotMatch(c,/secrets\./);
  assert.match(c,/permissions:\n\s+contents: read\n/);
  assert.match(c,/persist-credentials: false/);
});
test('firmar: solo main/dev, sin código del repo, temporales restrictivos, falla cerrado y huella fija',()=>{
  const f=trabajo('firmar');
  assert.match(f,/if: github\.ref == 'refs\/heads\/main' \|\| github\.ref == 'refs\/heads\/dev'/);
  for(const t of [/actions\/checkout/,/\bnpm\b/,/\bnode\b/,/\bnpx\b/,/gradlew/,/contents: write/])assert.doesNotMatch(f,t);
  for(const t of ['umask 077','mktemp -d',"trap 'rm -rf \"$T\"' EXIT",'set -euo pipefail','exit 1','apksigner" verify --print-certs','"$H" = "$HUELLA_PRODUCCION"','[ "$N" -eq 1 ]'])assert.ok(f.includes(t),t);
  assert.ok(f.indexOf('HUELLA_PRODUCCION')<f.indexOf('upload-artifact'),'la huella se revisa antes de entregar');
  assert.match(wf,/HUELLA_PRODUCCION: [0-9a-f]{64}\n/);
  // build-tools fija (35.0.0) en un runner fijo; nunca la más alta instalada.
  assert.match(f,/runs-on: ubuntu-24\.04\n/);
  assert.ok(f.includes('BT="$ANDROID_HOME/build-tools/35.0.0"'));
  assert.ok(f.includes('for h in zipalign apksigner aapt2; do'));
  assert.ok(f.includes('[ -x "$BT/$h" ] ||'));
  assert.doesNotMatch(f,/sort -V|tail -1|build-tools\/\*/);
  assert.ok(f.indexOf('build-tools/35.0.0')<f.indexOf('zipalign" -p'),'se valida antes de usarla');
});
test('publicar: solo main, nunca reemplaza ni activa',()=>{
  const p=trabajo('publicar');
  assert.match(p,/if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(p,/needs: \[compilar, firmar\]/);
  assert.doesNotMatch(p,/--clobber|release upload|release delete|secrets\.|-X PUT|--method PUT|actions\/checkout/,"solo lee version.json, nunca lo escribe");
  assert.ok(p.indexOf('gh release view')<p.indexOf('gh release create'));
  assert.match(p,/ya existe\. No se reemplaza/);
});
test('permisos mínimos por defecto',()=>{
  assert.match(wf,/\npermissions: \{\}\n/);
  // Escriben solo publicar (Release) y activar (version.json); compilar y firmar nunca.
  assert.equal((wf.match(/contents: write/g)||[]).length,2);
  assert.match(trabajo('publicar'),/contents: write/);
  assert.match(trabajo('activar'),/contents: write/);
});
