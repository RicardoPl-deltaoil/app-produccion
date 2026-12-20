// El cliente real con almacenamiento de prueba y respuestas controladas, sin llamar al portal.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const L=require('../www/logica.js');
const js=fs.readFileSync(path.join(__dirname,'../www/app.js'),'utf8');
function cliente(){
  const store=new Map(),requests=[];
  const el={classList:{toggle(){}},hidden:true};
  const localStorage={
    getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)
  };
  const ctx={localStorage,L,CONFIG:{API_URL:'/simulado'},window:{addEventListener(){}},
    navigator:{onLine:true},document:{hidden:true,addEventListener(){},getElementById:()=>el,querySelector:()=>el},
    fetch:(_,opt)=>new Promise(resolve=>requests.push({req:JSON.parse(opt.body),res:data=>resolve({text:async()=>JSON.stringify({ok:true,data})})})),
    setTimeout(){},clearTimeout(){},setInterval(){}};
  const fin=js.lastIndexOf('const previa=get(LS.ses,');
  assert.ok(fin>0);
  vm.runInNewContext(js.slice(0,fin)+'window.api={iniciar,migrar,encolar,datos,bandeja,aceptarLote,sync};})();',ctx);
  return {...ctx.window.api,store,requests,localStorage};
}
const a={user:'a',role:'jefe_produccion',token:'sim-a'},b={user:'b',role:'calidad',token:'sim-b'};
test('la migración de 0.5 conserva la bandeja y no la envía desde otra cuenta',()=>{
  const c=cliente();
  c.store.set('pr_ses',JSON.stringify({user:a.user,token:null}));
  c.store.set('pr_datos',JSON.stringify({usuario:a.user,rol:a.role,ordenes:[]}));
  c.store.set('pr_out',JSON.stringify([{k:'pendiente'}]));
  c.migrar(b);c.iniciar(b);assert.equal(c.bandeja().length,0);
  c.iniciar(a);assert.equal(c.bandeja().length,1);assert.equal(c.bandeja()[0].k,'pendiente');
  c.iniciar(b);assert.equal(c.bandeja().length,0);
});
test('una sincronización de la cuenta anterior no cambia las órdenes de la nueva',async()=>{
  const c=cliente();c.iniciar(a);
  const espera=c.sync();c.iniciar(b);
  c.requests[0].res({v:'uno',inicio:{usuario:a.user,rol:a.role,ordenes:[{id:1}]}});
  await espera;
  assert.equal(c.datos().ordenes.length,0);
  assert.equal(c.store.has('pr_datos'),false);
});
test('una sesión vencida conserva el envío y el mismo identificador de operación',()=>{
  const c=cliente();c.iniciar(a);
  const op={id:'local'};c.encolar('plantaAccion',op);
  c.aceptarLote({resultados:[{k:op.k,error:'SESION_EXPIRADA'}],sinCambios:true},a);
  c.iniciar({...a,token:'nuevo'});
  assert.equal(c.bandeja()[0].k,op.k);
  c.aceptarLote({resultados:[{k:op.k,ok:true}],sinCambios:true},a);
  assert.equal(c.bandeja().length,0);
});
test('si no hay espacio, no anuncia una operación guardada',()=>{
  const c=cliente();c.iniciar(a);
  c.localStorage.setItem=()=>{throw new Error('lleno')};
  assert.equal(c.encolar('plantaCrearOrden',{id:'una'}),false);
  assert.equal(c.bandeja().length,0);
});
