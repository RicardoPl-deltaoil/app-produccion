// Activación automática de versiones estables (sin valores reales).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const R=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const and=R('.github/workflows/android.yml'),act=R('.github/workflows/activar-actualizacion.yml');
const trabajo=(wf,n)=>{const i=wf.indexOf('\n  '+n+':\n');assert.ok(i>0,'falta '+n);const r=wf.slice(i+1);const j=r.slice(1).search(/\n  [a-z][\w-]*:\n/);return j<0?r:r.slice(0,j+1);};
const run=act.slice(act.indexOf('run: |'));

test('android.yml llama a la activación solo en main y después de publicar',()=>{
  const a=trabajo(and,'activar');
  assert.match(a,/needs: \[compilar, publicar\]/);
  assert.match(a,/if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(a,/uses: \.\/\.github\/workflows\/activar-actualizacion\.yml\n/);
  assert.match(a,/version: \$\{\{ needs\.compilar\.outputs\.version \}\}/);
  assert.doesNotMatch(a,/secrets|minima/,'sin secretos y sin obligar');
});

test('activar: reutilizable, solo main, sin código del repo y SDK fijo',()=>{
  assert.match(act,/\n  workflow_call:\n/);assert.match(act,/\n  workflow_dispatch:\n/);
  assert.match(act,/\npermissions: \{\}\n/);
  const j=trabajo(act,'activar');
  assert.match(j,/if: github\.ref == 'refs\/heads\/main'\n/);
  assert.match(j,/runs-on: ubuntu-24\.04\n/);
  assert.match(j,/permissions:\n\s+contents: write\n/);
  assert.match(j,/concurrency:\n\s+group: activar-actualizacion\n\s+cancel-in-progress: false/);
  for(const t of [/actions\/checkout/,/\bnode\b/,/\bnpm\b/,/\bnpx\b/,/git push/,/sort -V/,/build-tools\/\*/,/secrets\./])assert.doesNotMatch(act,t);
  assert.ok(run.includes('BT="$ANDROID_HOME/build-tools/35.0.0"'));
  assert.ok(run.indexOf('build-tools/35.0.0')<run.indexOf('apksigner" verify'));
  for(const t of ['set -euo pipefail','umask 077','mktemp -d',"trap 'rm -rf \"$T\"' EXIT"])assert.ok(run.includes(t),t);
  assert.match(act,/V: \$\{\{ inputs\.version \}\}/,'las entradas van por env');
  assert.doesNotMatch(run,/\$\{\{/,'nada interpolado en el script');
});

test('activar: solo estable y latest, firma única fija, paquete, versión y hash',()=>{
  for(const t of ["'.draft'","'.prerelease'",'releases/latest','"$LATEST" = "v$V"','[ "$OK" = si ]',
    '[ "$N" -eq 1 ]','"$H" = "$HUELLA_PRODUCCION"','"$PKG" = "$PAQUETE"','"$VN" = "$V"',
    'latest/download/$APK_NOMBRE','"$SHA" = "$(sha256sum "$T/latest.apk"'])assert.ok(run.includes(t),t);
  assert.match(act,/HUELLA_PRODUCCION: f596e418fd3e91d21b38386d99abaac0617b3ad7d42eb85a826379510eab4784\n/);
  assert.match(act,/PAQUETE: co\.deltaoil\.produccion\n/);
  assert.ok(run.indexOf('"$H" = "$HUELLA_PRODUCCION"')<run.indexOf('-X PUT'),'todo se revisa antes de escribir');
});

test('activar: no retrocede, versionCode creciente, reintento idempotente y sin carreras',()=>{
  const i=run.indexOf('if [ "$ACT" = "$V" ]'),k=run.indexOf('No se retrocede'),p=run.indexOf('-X PUT');
  assert.ok(i>0&&i<k&&k<p,'primero reintento, luego no retroceder, al final escribir');
  assert.ok(run.slice(i,k).includes('exit 0'),'mismo APK ya anunciado = nada que hacer');
  assert.ok(run.slice(i,k).includes('otro APK'),'misma versión con otro APK = error');
  assert.ok(run.includes('"$(vnum "$V")" -gt "$(vnum "$ACT")"'));
  assert.ok(run.includes('[ "$VC" -gt "$VCA" ] && [ "$VC" -gt "$VCG" ]'));
  assert.ok(run.includes('--arg sha "$SHA_ARCHIVO"')&&run.includes('sha:$sha'),'escribe con el sha leído (sin pisar)');
  assert.ok(run.includes('contents/version.json?ref=main'));
});

test('activar: version.json compatible con 0.5.0/0.6.0 y el actualizador',()=>{
  assert.ok(run.includes('url:($r+"latest/download/"+$n)'));
  assert.ok(run.includes('apkUrl:($r+"download/v"+$v+"/"+$n)'));
  assert.ok(run.includes('canal:"estable"'));
  assert.match(run,/R="https:\/\/github\.com\/RicardoPl-deltaoil\/app-produccion\/releases\/"/);
  assert.match(run,/APK_NOMBRE|produccion-delta-oil\.apk/);
  assert.match(act,/APK_NOMBRE: produccion-delta-oil\.apk\n/);
  // Lo que escribe cumple lo que exige www/actualizador.js.
  const U=require('../www/actualizador.js');
  const r='https://github.com/RicardoPl-deltaoil/app-produccion/releases/';
  const v={apk:'0.6.3',url:r+'latest/download/produccion-delta-oil.apk',canal:'estable',apkUrl:r+'download/v0.6.3/produccion-delta-oil.apk',versionCode:10100,sha256:'a'.repeat(64)};
  assert.equal(v.url,U.LATEST);assert.equal(v.apkUrl,U.apkUrl('0.6.3'));
  assert.equal(U.evaluar(v,{version:'0.6.2',nativo:true,plugin:true}).accion,'auto');
});

test('la versión de la app es estable, mayor que la beta 0.6.1 y no menor que lo anunciado',()=>{
  const U=require('../www/actualizador.js');
  const pkg=require('../package.json').version;
  assert.match(pkg,/^\d+\.\d+\.\d+$/,'en main solo versiones estables X.Y.Z');
  assert.ok(U.vnum(pkg)>U.vnum('0.6.1'),'los beta 0.6.1 deben ver la siguiente');
  assert.ok(U.vnum(JSON.parse(R('version.json')).apk)<=U.vnum(pkg));
  assert.equal(require('../package-lock.json').version,pkg);
});

test('publicar: nunca reemplaza y no deja que una beta, inválida o más vieja sea latest',()=>{
  const p=trabajo(and,'publicar'),r=p.slice(p.indexOf('run: |'));
  assert.doesNotMatch(p,/--clobber|release upload|release delete|actions\/checkout|\bnode\b|\bnpm\b/);
  const ya=r.indexOf('gh release view "$TAG"'),fmt=r.indexOf('=~ $SEMVER'),lat=r.indexOf('releases/latest'),
    anu=r.indexOf('contents/version.json?ref=main'),crea=r.indexOf('gh release create');
  assert.ok(ya>0&&ya<fmt,'reintento: si el Release ya existe se sale antes de todo');
  assert.ok(r.slice(ya,fmt).includes('exit 0'));
  assert.ok(fmt<lat&&lat<anu&&anu<crea,'formato, latest y anuncio se revisan antes de crear');
  assert.ok(r.includes('"$(vnum "$V")" -gt "$(vnum "$LAT")"'));
  assert.ok(r.includes('"$(vnum "$V")" -gt "$(vnum "$ANU")"'));
  assert.match(r,/SEMVER='\^\[0-9\]\{1,3\}/);
  // Si no se puede leer latest, falla cerrado (no asume 0.0.0).
  assert.ok(r.includes(`--jq '.tag_name') || { echo "::error::No se pudo leer releases/latest. No se publica."; exit 1; }`));
  assert.doesNotMatch(r,/v0\.0\.0|LAT=v/);
});
