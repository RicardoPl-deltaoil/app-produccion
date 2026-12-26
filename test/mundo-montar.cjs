// Hojas simuladas de ERP_PLANTA y del registro del portal, para probar MontarServidor.gs sin tocar nada real.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const AHORA = Date.parse('2026-12-24T18:00:00Z'), HOY = '2026-12-24';
const CAB = ['ID_Orden', 'Fecha', 'ID_Ref', 'Cantidad_Programada', 'Herramienta', 'Estatus', 'Hora_Inicio', 'Hora_Fin', 'Cantidad_Real', 'Observaciones', 'Prioridad', 'Lote/Fecha FP', 'Equipo_Envasado', 'Fecha_Fin', 'Fecha FF', 'Pesos_referencia', 'Material_Alistado', 'Ref_PP', 'Galones_Programados'];
const REFS = [['ID_Ref', 'Nombre_Producto', 'Ref_PP', 'Factor_Galones'], ['30010000001', 'ACEITE A PRES 1/4', 'PP ACEITE A', '1'], ['30010000002', 'ACEITE B PRES 1/6', 'PP ACEITE B', '0,25'],
  ['30008000803', 'GRASA LITIO ROJA EP NLGI 2 PRES 15/1', 'PP GRASA', '4,58'], ['30008000804', 'GRASA CALCIO PRES 15/1', 'PP GRASA C', '4,58']];
const PROG = () => [CAB.slice(),
  ['aaaa0001', '20/12/2026', 'ACEITE A PRES 1/4', '10', 'PRENSA', 'Finalizada', '8:00:00', '9:00:00', '10'],
  ['bbbb0002', '24/12/2026', 'ACEITE B PRES 1/6', '7', '', 'En Proceso', '7:00:00'],
  ['ORD-9', '24/12/2026', 'GRASA LITIO ROJA EP NLGI 2 PRES 15/1', '7', 'FILTRO', 'Finalizada', '8:00:00', '9:00:00', '7'],
  [], []];

function mundo(opciones = {}) {
  const ganchos = { insertar: null, antes: null, despues: null };
  function hoja(filas, esPrograma) {
    const h = {
      filas,
      getLastRow: () => h.filas.length,
      getMaxRows: () => Math.max(h.filas.length, 1000),
      getMaxColumns: () => 26,
      setFrozenRows() {},
      insertRowsAfter(tras, n) { if (esPrograma && ganchos.insertar) { const g = ganchos.insertar; ganchos.insertar = null; g(); } while (h.filas.length < tras) h.filas.push([]); h.filas.splice(tras, 0, ...Array.from({ length: n }, () => [])); },
      deleteRow(n) { h.filas.splice(n - 1, 1); },
      getRange(f, c, nf = 1, nc = 1) {
        const r = {
          getDisplayValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => String((h.filas[f - 1 + i] || [])[c - 1 + j] ?? ''))),
          setValues(v) {
            const gancho = esPrograma && ganchos.antes; if (gancho) { ganchos.antes = null; gancho(); }
            v.forEach((fila, i) => { const d = (h.filas[f - 1 + i] = h.filas[f - 1 + i] || []); fila.forEach((x, j) => { d[c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; }); });
            if (esPrograma && ganchos.despues) { const g = ganchos.despues; ganchos.despues = null; g(); }
            return r;
          },
          setNumberFormat: () => r,
          getValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => (h.filas[f - 1 + i] || [])[c - 1 + j] ?? '')),
          getFormulas: () => Array.from({ length: nf }, () => Array.from({ length: nc }, () => '')),
        };
        return r;
      },
    };
    return h;
  }
  const prog = hoja(opciones.prog || PROG(), true);
  const paradas = hoja([['ID_Parada', 'ID_Orden', 'Hora_Inicio_Parada', 'Hora_Fin_Parada', 'Motivo', 'Detalle']]);
  const operarios = hoja([['ID_Registro', 'ID_Orden', 'Codigo_Operario', 'Hora_Inicio_Operario', 'Hora_Fin_Operario']]);
  const erp = { PROGRAMACION: prog, PARADAS: paradas, REGISTRO_OPERARIOS: operarios, REFERENCIAS: hoja(opciones.refs || REFS) };
  const registro = {};
  let n = 0;
  const cache = new Map();
  const Fecha = class extends Date { constructor(...a) { if (a.length) super(...a); else super(AHORA); } static now() { return AHORA; } };
  const bogota = (d) => new Date(d.getTime() - 5 * 3600000).toISOString();
  const ctx = {
    Date: Fecha, console, RPC_FUNCS_: {}, RPC_MODULE_: {}, PROD_ERP_ID_: 'erp', CURRENT_ROLE_: '', CURRENT_USER_: '', CURRENT_MODULES_: ['produccion'],
    prodRegistro_: () => ({ getSheetByName: (k) => registro[k] || null, insertSheet: (k) => (registro[k] = hoja([])) }),
    prodLock_: () => ({ releaseLock() {} }),
    prodCacheGet_: (k) => (cache.has(k) ? JSON.parse(cache.get(k)) : null),
    prodCachePut_: (k, o) => cache.set(k, JSON.stringify(o)),
    prodLog_() {},
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k) }) },
    SpreadsheetApp: { flush() {}, openById: () => ({ getSheetByName: (k) => erp[k] || null, getSpreadsheetTimeZone: () => 'America/Bogota' }) },
    Utilities: {
      getUuid: () => (++n + 0xf000).toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000',
      formatDate: (d, tz, f) => (f === 'yyyy-MM-dd' ? bogota(d).slice(0, 10) : bogota(d).slice(0, 19).replace('T', ' ')),
      parseDate: (s) => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4), // como la muestra la hoja
      DigestAlgorithm: { MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_, t) => [...crypto.createHash('md5').update(t, 'utf8').digest()],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
    },
  };
  vm.createContext(ctx);
  for (const f of ['PlantaServidor.gs', 'SolicitudesServidor.gs', 'MontarServidor.gs'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'portal', f), 'utf8'), ctx, { filename: f });
  const como = (rol, usuario = rol) => { ctx.CURRENT_ROLE_ = rol; ctx.CURRENT_USER_ = usuario; return ctx; };
  return {
    ctx, como, prog, paradas, operarios,
    registro: (nombre, filas) => { registro[nombre] = hoja(filas); },
    seguimiento: (fila) => { erp.APP_SEGUIMIENTO = hoja([['id', 'estado', 'material'], fila]); },
    cargas: () => { const h = registro.APP_CARGAS; if (!h) return []; const [cab, ...filas] = h.filas; return filas.map((r) => Object.fromEntries(cab.map((c, i) => [c, String(r[i] ?? '')]))); },
    alInsertar: (f) => { ganchos.insertar = f; },
    alEscribirPrograma: (antes, despues) => { ganchos.antes = antes; ganchos.despues = despues || null; },
  };
}
module.exports = { mundo, CAB, HOY, AHORA };
