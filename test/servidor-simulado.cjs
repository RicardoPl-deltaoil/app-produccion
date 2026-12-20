// Servidor de prueba local: sirve www/ y simula el doPost del portal con la lógica real de PlantaServidor.gs.
// Uso: node test/servidor-simulado.cjs [puerto]   → abrir http://localhost:8787 (clave de todos: Prueba123)
const http=require('http'),fs=require('fs'),path=require('path'),vm=require('vm')
const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},Date,JSON,Math,Number,String,Array,Object,Error,isFinite}
vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','portal','PlantaServidor.gs'),'utf8'),ctx)
const USUARIOS={'prueba.jefe':'jefe_produccion','prueba.supervisor':'supervisor','prueba.almacen':'almacenista','prueba.envasado':'envasado','prueba.envasado2':'envasado','prueba.calidad':'calidad'}
const sesiones={},ordenes=[],hechos=new Set();let n=0,ver='v0'
const LAT=Number(process.env.LAT||0) // demora simulada por llamada (ms), ej. LAT=1400 como Apps Script
const catalogo={productos:[['0030003000101','MOTORVID 20W50 1/4 GL',120],['0030004000201','IGNITION 15W40 GL',35],['0030008000301','GRASA LITIO 1 LB',0]],actualizado:new Date().toISOString()}
const inventario={fecha:new Date().toISOString(),filas:catalogo.productos.map(p=>[p[0],p[1],String(p[2]),'UND'])}
function empaque(codigo,plan){return ctx.plantaCalcEmpaque_([['0010004000010','ENVASE 1/4 GL','','UND',1],['0010007000002','TAPA ROSCA','','UND',1],['0010006000003','ETIQUETA '+codigo.slice(-3),'','UND',1],['0010005000001','CAJA X24','','UND',1/24],['0020010000001','PP','','GL',.25]],plan,{'0010004000010':500,'0010007000002':20,'0010005000001':10})}
function fn(s,nombre,a){
  const rol=s.rol,u=s.u,jefe=ctx.plantaEsJefe_(rol),req=()=>{if(!jefe)throw new Error('Solo jefe de producción o supervisor.')}
  if(nombre==='plantaInicio')return {usuario:u,rol,jefe,ordenes:ordenes.filter(o=>ctx.plantaVisible_(rol,u,o,Date.now())).map(o=>ctx.plantaRecortar_(rol,o)),envasadores:jefe?Object.keys(USUARIOS).filter(k=>USUARIOS[k]==='envasado'):undefined,operarios:[['123','DANIEL POLO'],['126','ANA RUIZ'],['131','LUIS MORA'],['98','PEDRO GIL']],herramientas:ctx.PLANTA_HERRAMIENTAS_,motivos:ctx.PLANTA_MOTIVOS_,hora:new Date().toISOString()}
  if(nombre==='plantaInventario'){req();return inventario}
  if(nombre==='plantaCatalogo'){req();return catalogo}
  if(nombre==='plantaEmpaqueProducto'){req();return empaque(a.codigo,a.plan)}
  if(nombre==='plantaCrearOrden'){req();if(hechos.has(a.k))return ordenes.find(o=>o.id===a.id);hechos.add(a.k);const d={...a,numero:'OE-PRUEBA-'+(++n),empaque:empaque(a.codigo,a.plan),refNombre:a.producto+' PRES',refPP:'PP '+a.producto,factorGalones:.25};const o=ctx.plantaAplicar_(rol,u,null,'crear',d).orden;ordenes.unshift(o);ver='v'+Date.now();return o}
  if(nombre==='plantaAccion'){const i=ordenes.findIndex(o=>o.id===a.id);if(i<0)throw new Error('No existe la orden.');if(hechos.has(a.k))return ordenes[i];const o=ctx.plantaAplicar_(rol,u,ordenes[i],a.accion,a).orden;hechos.add(a.k);ordenes[i]=o;ver='v'+Date.now();return ctx.plantaRecortar_(rol,o)}
  if(nombre==='verErp'){const fF=v=>new Date(v).toLocaleDateString('es-CO'),fH=v=>new Date(v).toLocaleTimeString('es-CO',{hour12:false});return ctx.plantaFilasErp_(ordenes,fF,fH)}
  throw new Error('Función no permitida.')
}
function api(r){
  if(r.app!=='produccion')throw new Error('Falta app')
  if(r.a==='login'){if(!USUARIOS[r.usuario]||r.contrasena!=='Prueba123')throw new Error('Usuario o contraseña incorrectos.');const t='t'+Math.random().toString(16).slice(2);sesiones[t]={u:r.usuario,rol:USUARIOS[r.usuario]};return {token:t,user:r.usuario,role:USUARIOS[r.usuario],mustChange:false}}
  const s=sesiones[r.token];if(!s)throw new Error('SESION_EXPIRADA')
  if(r.a==='logout'){delete sesiones[r.token];return {ok:true}}
  if(r.a==='rpc')return fn(s,r.fn,(r.args||[])[0]||{})
  if(r.a==='lote'){const res=(r.ops||[]).map(op=>{try{return {k:op.k,ok:true,data:fn(s,op.fn,op.args[0])}}catch(e){return {k:op.k,ok:false,error:e.message}}});const v=ver;if(!(r.ops||[]).length&&r.desde===v)return {resultados:res,v,sinCambios:true};return {resultados:res,v,inicio:fn(s,'plantaInicio')}}
  throw new Error('Acción no válida.')
}
const puerto=Number(process.argv[2]||8787),www=path.join(__dirname,'..','www')
http.createServer((q,res)=>{
  if(q.method==='POST'&&q.url==='/api'){let b='';q.on('data',c=>b+=c);q.on('end',()=>setTimeout(()=>{let out;try{out={ok:true,data:api(JSON.parse(b))}}catch(e){out={ok:false,error:e.message}}res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(out))},LAT));return}
  let f=q.url.split('?')[0];if(f==='/')f='/index.html'
  if(f==='/erp'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(fn({rol:'admin',u:'x'},'verErp')))}
  if(f==='/config.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end("window.CONFIG={API_URL:'/api',VERSION:'0.6.0 local',UPDATE_URL:''};")}
  const p=path.join(www,path.normalize(f).replace(/^(\.\.[\/\\])+/,''));if(!p.startsWith(www)||!fs.existsSync(p)){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(res)
}).listen(puerto,'127.0.0.1',()=>console.log('http://localhost:'+puerto))
