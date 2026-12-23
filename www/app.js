/* App de producción · Delta Oil
   Mismo ingreso del portal. Lo que se registra sin señal queda en el celular (bandeja)
   y se envía solo cuando vuelve la conexión. Cada registro lleva un id propio: un reintento no duplica. */
(function(){
'use strict';
var LS={ses:'pr_ses',datos:'pr_datos',out:'pr_out',err:'pr_err'};
var app=document.getElementById('app'),net=document.getElementById('net');
var st={tab:'ordenes',sync:false,inv:null,cat:null,q:'',lastNet:''};
function $(id){return document.getElementById(id);}
function get(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
function set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){toast('Sin espacio en el celular.');}}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function uid(p){var r=(window.crypto&&crypto.randomUUID)?crypto.randomUUID().replace(/-/g,''):(Date.now().toString(36)+Math.random().toString(36).slice(2));return p+r.slice(0,24);}
function ses(){return get(LS.ses,null);}
function datos(){return get(LS.datos,{ordenes:[]});}
function cls(x){return String(x||'').replace(/\s+/g,'_');}
function cuando(iso){var d=new Date(iso);return isNaN(d)?'':d.toLocaleString('es-CO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});}
function num(n){return n==null||n===''?'—':Number(n).toLocaleString('es-CO',{maximumFractionDigits:2});}
var tt;function toast(m){var t=document.querySelector('.toast');if(!t){t=document.createElement('div');t.className='toast';document.body.appendChild(t);}t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(function(){t.hidden=true;},3800);}

// ---------- servidor ----------
function call(body){
  if(!CONFIG.API_URL)return Promise.reject(new Error('La app aún no está conectada al servidor.'));
  body.app='produccion';
  var ctl=window.AbortController?new AbortController():null,tm=setTimeout(function(){if(ctl)ctl.abort();},45000);
  return fetch(CONFIG.API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),signal:ctl?ctl.signal:undefined,redirect:'follow',credentials:'omit',cache:'no-store'})
    .then(function(r){return r.text();},function(){var e=new Error('Sin conexión');e.net=true;throw e;})
    .then(function(t){clearTimeout(tm);var j;try{j=JSON.parse(t);}catch(x){var e=new Error('El servidor no respondió bien.');e.net=true;throw e;}if(!j.ok)throw new Error(j.error||'Error del servidor');return j.data;},function(e){clearTimeout(tm);throw e;});
}
function auth(e){
  if(/SESION_EXPIRADA/.test(e.message)){var s=ses();if(s){s.token=null;set(LS.ses,s);}render();toast('Tu sesión venció. Ingresa de nuevo; lo pendiente no se pierde.');}
  else if(/CAMBIO_CONTRASENA/.test(e.message)){st.clave=true;render();}
  throw e;
}
function rpc(fn,args){return call({a:'rpc',token:(ses()||{}).token,fn:fn,args:args||[]}).catch(auth);}

// ---------- bandeja y sincronización ----------
function bandeja(){return get(LS.out,[]);}
function encolar(fn,arg){var o=bandeja();arg.k=uid('K');o.push({k:arg.k,fn:fn,args:[arg],id:arg.id});set(LS.out,o);}
function pendiente(id){return bandeja().some(function(x){return x.id===id;});}
// Tiempo real: mientras la pantalla está prendida, pregunta cada ~1 s si algo cambió (respuesta corta si no).
function sync(){
  var s=ses();if(!s||!s.token)return Promise.resolve();
  if(st.sync){st.otra=true;return Promise.resolve();}
  if(!navigator.onLine){estado();return Promise.resolve();}
  var ops=bandeja().slice(0,15),visible=!!ops.length||!st.ver;
  st.sync=true;st.vis=visible;st.otra=false;if(visible)estado();
  return call({a:'lote',token:s.token,ops:ops,desde:ops.length?'':(st.ver||'')}).catch(auth).then(function(r){
    if(r.v)st.ver=r.v;
    if(r.sinCambios){st.lastNet='';st.nada=true;return;}st.nada=false;
    var res={};(r.resultados||[]).forEach(function(x){res[x.k]=x;});
    var errs=get(LS.err,[]),quedan=bandeja().filter(function(op){var x=res[op.k];if(!x)return true;if(x.ok)return false;if(x.reintentar)return true;errs.push(x.error);toast('No se pudo registrar: '+x.error);return false;});
    set(LS.out,quedan);set(LS.err,errs.slice(-5));
    if(r.corte)auth(new Error(r.corte));
    if(r.inicio){var nuevas={};quedan.forEach(function(op){if(op.fn==='plantaCrearOrden')nuevas[op.id]=1;});
      var ya={};(r.inicio.ordenes||[]).forEach(function(o){ya[o.id]=1;});
      var loc=(datos().ordenes||[]).filter(function(o){return nuevas[o.id]&&!ya[o.id];});
      r.inicio.ordenes=loc.concat(r.inicio.ordenes||[]);set(LS.datos,r.inicio);}
    st.lastNet='';
    if(quedan.length&&ops.length===15)return sync();
  }).catch(function(e){if(e.net)st.lastNet='sin conexión con el servidor';}).then(function(){st.sync=false;
    if(st.nada&&!st.lastNet){st.nada=false;}else if(!abierto())render(true);else estado();
    if(st.otra)return sync();});
}
function ciclo(){
  clearTimeout(st.loop);st.loop=null;
  if(document.hidden){return;}
  sync().then(function(){clearTimeout(st.loop);if(!document.hidden)st.loop=setTimeout(ciclo,st.lastNet?10000:400);});
}
function abierto(){return !$('modal').hidden||/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'');}
function estado(){
  var n=bandeja().length,s=ses(),dentro=!!(s&&s.token),errs=get(LS.err,[]);
  $('btnSync').hidden=!dentro;$('btnSalir').hidden=!dentro;var ocup=st.sync&&st.vis;$('btnSync').textContent=ocup?'…':'Actualizar';$('btnSync').disabled=ocup;
  $('who').textContent=dentro?(s.user+' · '+(L.ROLES[s.role]||s.role)):'';
  var m='',c='';
  if(dentro&&!navigator.onLine)m='Sin señal.'+(n?' '+n+' registro(s) se enviarán solos.':'');
  else if(n&&st.lastNet)m='No se pudo enviar ('+st.lastNet+'). '+n+' pendiente(s). Toca Actualizar.';
  else if(n)m=n+' registro(s) por enviar…';
  else if(errs.length){m=errs[errs.length-1];c='err';}
  net.className=m?'show '+c:'';net.textContent=m;
}

// ---------- pantallas ----------
function render(keep){
  var y=window.scrollY,s=ses();estado();
  if(!s||!s.token)return vLogin();
  if(st.clave)return vClave();
  var tabs=L.pestanas(s.role);if(!tabs.some(function(t){return t[0]===st.tab;}))st.tab=tabs[0]?tabs[0][0]:'ordenes';
  var h='<div class="tabs">'+tabs.map(function(t){return '<button data-tab="'+t[0]+'" class="'+(st.tab===t[0]?'on':'')+'">'+esc(t[1])+'</button>';}).join('')+'</div><div id="vista"></div>';
  app.innerHTML=h;
  [].forEach.call(app.querySelectorAll('[data-tab]'),function(b){b.onclick=function(){st.tab=b.getAttribute('data-tab');st.q='';render();};});
  if(st.tab==='nueva')vNueva();else if(st.tab==='bodega')vBodega();else vLista();
  if(keep)window.scrollTo(0,y);
}
function vLogin(){
  var s=ses();
  app.innerHTML='<div class="logo">Producción</div><div class="card"><form id="f"><label for="u">Usuario</label><input id="u" autocomplete="username" autocapitalize="none" required value="'+esc(s&&s.user||'')+'"><label for="p">Contraseña</label><input id="p" type="password" autocomplete="current-password" required><button class="btn pri full" id="b" style="margin-top:14px">Ingresar</button><div class="err" id="e"></div></form></div><p class="hint" style="text-align:center">Usa tu usuario de la Plataforma Operativa.<br>Versión '+esc(CONFIG.VERSION)+'</p>';
  $('f').onsubmit=function(ev){ev.preventDefault();var b=$('b');b.disabled=true;$('e').textContent='';
    call({a:'login',usuario:$('u').value.trim(),contrasena:$('p').value}).then(function(r){
      st.ver='';var prev=ses();if(prev&&prev.user!==r.user){set(LS.out,[]);set(LS.datos,{ordenes:[]});}
      set(LS.ses,{token:r.token,user:r.user,role:r.role});set(LS.err,[]);st.clave=!!r.mustChange;st.tab='ordenes';render();if(!r.mustChange)sync();
    }).catch(function(e){b.disabled=false;$('e').textContent=e.net?'Sin conexión con el servidor.':e.message;});};
}
function vClave(){
  app.innerHTML='<div class="card"><h2>Crea tu contraseña</h2><p class="hint">Primer ingreso o clave restablecida. Mínimo 8 caracteres, con letras y números.</p><form id="f"><label>Contraseña temporal</label><input id="a" type="password" required><label>Nueva contraseña</label><input id="n" type="password" required autocomplete="new-password"><label>Repite la nueva</label><input id="n2" type="password" required autocomplete="new-password"><button class="btn pri full" id="b" style="margin-top:14px">Guardar</button><div class="err" id="e"></div></form></div>';
  $('f').onsubmit=function(ev){ev.preventDefault();if($('n').value!==$('n2').value){$('e').textContent='No coinciden.';return;}var b=$('b');b.disabled=true;
    call({a:'cambiarClave',token:ses().token,actual:$('a').value,nueva:$('n').value}).then(function(){st.clave=false;toast('Contraseña guardada.');render();sync();}).catch(function(e){b.disabled=false;$('e').textContent=e.message;});};
}
function vLista(){
  var s=ses(),d=datos(),lista=L.filtrar(s.role,st.tab,d.ordenes||[]);
  var h=lista.length?lista.map(function(o){return tarjeta(o,s);}).join(''):'<div class="vacio">Sin órdenes aquí.</div>';
  if(d.hora)h+='<p class="hint" style="text-align:center">Actualizado '+esc(cuando(d.hora))+'</p>';
  $('vista').innerHTML=h;
  [].forEach.call($('vista').querySelectorAll('[data-acc]'),function(b){b.onclick=function(){abrirAccion(b.getAttribute('data-id'),b.getAttribute('data-acc'));};});
}
function tablaEmpaque(o,editable){
  var e=o.empaque||[];if(!e.length)return '<p class="hint">Sin fórmula de empaque para este producto.</p>';
  var ent={};((o.alistado||{}).items||[]).forEach(function(x){ent[x.codigo]=x.entregado;});
  return '<table><tr><th>Material</th><th class="n">Requerido</th><th class="n">Saldo B1</th>'+(editable||o.alistado?'<th class="n">Entregado</th>':'')+'</tr>'+e.map(function(m,i){
    var falta=m.saldo!=null&&m.saldo<m.requerido;
    return '<tr><td>'+esc(m.descripcion)+'<br><small class="hint">'+esc(m.codigo)+'</small></td><td class="n">'+num(m.requerido)+' '+esc(m.unidad)+'</td><td class="n'+(falta?' falta':'')+'">'+num(m.saldo)+'</td>'+
      (editable?'<td class="n"><input type="number" min="0" step="1" inputmode="numeric" data-ent="'+i+'" value="'+Math.ceil(m.requerido)+'" style="width:90px"></td>':o.alistado?'<td class="n">'+num(ent[m.codigo])+'</td>':'')+'</tr>';}).join('')+'</table>';
}
function tarjeta(o,s){
  var acc=L.acciones(s.role,s.user,o),alm=s.role==='almacenista',pend=pendiente(o.id);
  var h='<div class="card op '+cls(o.estado)+'"><div><span class="chip">'+esc(o.numero||'')+'</span><span class="chip '+cls(o.estado)+'">'+esc(o.estado)+'</span><span class="chip m-'+cls(o.material)+'">Empaque: '+esc(o.material)+'</span>'+(pend?'<span class="chip pend">Por enviar</span>':'')+'</div>';
  h+='<h3>'+esc(o.producto)+'</h3><div class="meta">'+esc(o.codigo)+' · Meta '+num(o.plan)+' und'+(o.fechaProgramada?' · '+esc(o.fechaProgramada):'')+(o.herramienta?' · '+esc(o.herramienta):'')+(o.prioridad?' · Prioridad '+esc(o.prioridad):'')+'</div>';
  if(!alm){var eq=(o.operarios||[]).map(nombreOp).join(', ');h+='<div class="meta">'+(eq?'👷 '+esc(eq):'')+(o.asignados&&o.asignados.length?' · 📱 '+esc(o.asignados.join(', ')):'')+(o.lote?' · Lote '+esc(o.lote):'')+'</div>';
    var pz=o.pesos||{};if(pz.min!=null||pz.optimo!=null||pz.max!=null)h+='<div class="meta">Peso mín '+num(pz.min)+' · óptimo '+num(pz.optimo)+' · máx '+num(pz.max)+'</div>';}
  if(o.hechas!=null)h+='<div class="meta"><b>'+num(o.hechas)+'</b> envasadas'+(o.incompleta?' (incompleta)':'')+(o.aprobadas!=null?' · <b>'+num(o.aprobadas)+'</b> aprobadas · '+num(o.rechazadas)+' rechazadas':'')+'</div>';
  if(o.pausa)h+='<div class="meta">⏸ En pausa desde '+esc(cuando(o.pausa.inicio))+': '+esc(o.pausa.motivo)+'</div>';
  (o.agenda||[]).filter(function(p){return Date.parse(p.inicio)>Date.now()-p.minutos*60000;}).forEach(function(p){h+='<div class="meta">🕑 Pausa programada '+esc(cuando(p.inicio))+' · '+num(p.minutos)+' min · '+esc(p.motivo)+'</div>';});
  if(o.devolucion&&o.material==='Pendiente')h+='<div class="meta falta">Devuelta por '+esc(o.devolucion.por)+': '+esc(o.devolucion.motivo)+'</div>';
  if(o.notaCierre)h+='<div class="meta">Nota de cierre: '+esc(o.notaCierre)+'</div>';
  if(o.motivoRechazo)h+='<div class="meta">Rechazo: '+esc(o.motivoRechazo)+'</div>';
  if(o.estado==='Por O2')h+='<div class="meta falta">Falta la O2 de SIIGO: jefe o supervisor deben revisar y cerrar.</div>';
  if(o.o2)h+='<div class="meta">O2 <b>'+esc(o.o2)+'</b> · '+esc((o.o2Registro||{}).por)+'</div>';
  if(alm)h+=tablaEmpaque(o,false);else if(o.empaque&&o.empaque.length)h+='<details><summary>Material de empaque</summary>'+tablaEmpaque(o,false)+'</details>';
  if(acc.length&&!pend)h+='<div class="acciones">'+acc.map(function(a,i){return '<button class="btn'+(i===0?' pri':'')+'" data-id="'+esc(o.id)+'" data-acc="'+a+'">'+esc(L.NOMBRE_ACCION[a])+'</button>';}).join('')+'</div>';
  return h+'</div>';
}
function motivos(){return (datos().motivos&&datos().motivos.length)?datos().motivos:L.MOTIVOS_PAUSA;}
function nombreOp(c){var r=(datos().operarios||[]).filter(function(x){return x[0]===c;})[0];return r?r[1]+' ('+c+')':c;}
function checksOperarios(marcados){var ops=datos().operarios||[];if(!ops.length)return '<p class="hint">No llegó la lista OPERARIOS.</p>';
  return '<input type="search" class="filtroOps" placeholder="Buscar operario" style="margin-bottom:6px"><div class="lista" style="max-height:30vh">'+ops.map(function(r){return '<label class="check" style="padding:6px 10px" data-n="'+esc((r[1]+' '+r[0]).toLowerCase())+'"><input type="checkbox" name="op" value="'+esc(r[0])+'"'+((marcados||[]).indexOf(r[0])>=0?' checked':'')+'>'+esc(r[1])+' <small class="hint">'+esc(r[0])+'</small></label>';}).join('')+'</div>';}
function activarFiltroOps(raiz){[].forEach.call(raiz.querySelectorAll('.filtroOps'),function(inp){inp.oninput=function(){var q=inp.value.toLowerCase().trim();[].forEach.call(inp.nextElementSibling.querySelectorAll('[data-n]'),function(l){l.hidden=q&&l.getAttribute('data-n').indexOf(q)<0;});};});}
function marcados(raiz,nombre){return [].map.call(raiz.querySelectorAll('input[name="'+nombre+'"]:checked'),function(x){return x.value;});}
function cerrarModal(){$('modal').hidden=true;$('mbox').innerHTML='';}
function abrirAccion(id,acc){
  var o=(datos().ordenes||[]).filter(function(x){return x.id===id;})[0];if(!o)return;
  var c='',env=(datos().envasadores||[]);
  var selMot='<label>Motivo</label><select id="mot">'+motivos().map(function(m){return '<option>'+esc(m)+'</option>';}).join('')+'</select><label>Detalle (opcional)</label><input id="det" maxlength="150">';
  if(acc==='iniciar')c=(o.material!=='Listo'?'<p class="hint">El empaque aún no está aprobado. Puedes iniciar igual.</p>':'')+'<label>Operarios que trabajan</label>'+checksOperarios(o.operarios);
  if(acc==='pausar')c=selMot;
  if(acc==='programar_pausa')c='<label>Inicio</label><input id="ini" type="datetime-local" required><label>Minutos</label><input id="min" type="number" min="1" step="1" required>'+selMot;
  if(acc==='devolver_material'||acc==='anular')c='<label>Motivo</label><input id="mot" maxlength="150" required>';
  if(acc==='reasignar')c='<label>Operarios</label>'+checksOperarios(o.operarios)+'<label>Celular de envasado (opcional)</label>'+env.map(function(u){return '<label class="check"><input type="checkbox" name="env" value="'+esc(u)+'"'+((o.asignados||[]).indexOf(u)>=0?' checked':'')+'>'+esc(u)+'</label>';}).join('');
  if(acc==='cerrar')c='<label>Cantidad real envasada (meta '+num(o.plan)+')</label><input id="hechas" type="number" min="0" step="1" inputmode="numeric" required><label>Lote / fecha FP</label><input id="lote" maxlength="80" value="'+esc(o.lote||'')+'"><label>Nota (obligatoria si queda incompleta)</label><textarea id="nota" maxlength="300"></textarea>';
  if(acc==='dictamen')c='<p>Envasadas: <b>'+num(o.hechas)+'</b> de '+num(o.plan)+(o.notaCierre?'<br><span class="hint">'+esc(o.notaCierre)+'</span>':'')+'</p><label>Unidades aprobadas</label><input id="apr" type="number" min="0" max="'+o.hechas+'" step="1" inputmode="numeric" required value="'+o.hechas+'"><p id="rech" class="hint">Rechazadas: 0</p><label>Motivo del rechazo</label><input id="mot" maxlength="300">';
  if(acc==='cerrar_o2')c='<p>Revisa lo que registró calidad'+(o.dictamen?' ('+esc(o.dictamen.por)+' · '+esc(cuando(o.dictamen.en))+')':'')+':</p><p>Meta <b>'+num(o.plan)+'</b> · Envasadas <b>'+num(o.hechas)+'</b><br>Aprobadas <b>'+num(o.aprobadas)+'</b> · Rechazadas <b>'+num(o.rechazadas)+'</b>'+(o.motivoRechazo?'<br>Motivo del rechazo: '+esc(o.motivoRechazo):'')+(o.notaCierre?'<br>Nota de envasado: '+esc(o.notaCierre):'')+'</p><label>O2 / número de orden subida a SIIGO</label><input id="o2" maxlength="40" autocomplete="off" required>';
  if(acc==='enviar_aprobacion')c='<p class="hint">Confirma lo que entregas para cada material.</p>'+tablaEmpaque(o,true)+'<label>Nota (opcional)</label><input id="nota" maxlength="300">';
  if(acc==='aceptar_material'&&o.alistado)c='<p class="hint">Alistado por '+esc(o.alistado.por)+' · '+esc(cuando(o.alistado.en))+(o.alistado.nota?'<br>'+esc(o.alistado.nota):'')+'</p>'+tablaEmpaque(o,false);
  $('mbox').innerHTML='<h2>'+esc(L.NOMBRE_ACCION[acc])+'</h2><p class="hint">'+esc(o.numero)+' · '+esc(o.producto)+'</p><form id="fa">'+c+'<div class="err" id="ea"></div><div class="acciones"><button class="btn pri">Confirmar</button><button type="button" class="btn" id="cx">Cancelar</button></div></form>';
  $('modal').hidden=false;$('cx').onclick=cerrarModal;activarFiltroOps($('fa'));
  if($('apr'))$('apr').oninput=function(){$('rech').textContent='Rechazadas: '+Math.max(0,(o.hechas||0)-Number($('apr').value||0));};
  $('fa').onsubmit=function(ev){ev.preventDefault();var p={id:o.id,accion:acc},v=function(k){return $(k)?$(k).value.trim():'';};
    try{
      if(acc==='pausar')p.motivo=v('mot')+(v('det')?' · '+v('det'):'');
      if(acc==='programar_pausa'){p.inicio=Date.parse(v('ini'));p.minutos=Number(v('min'));p.motivo=v('mot')+(v('det')?' · '+v('det'):'');if(!(p.inicio>Date.now()))throw new Error('La pausa debe ser a futuro.');}
      if(acc==='iniciar'){p.operarios=marcados($('fa'),'op');if(!p.operarios.length)throw new Error('Marca al menos un operario.');}
      if(acc==='devolver_material'||acc==='anular')p.motivo=v('mot');
      if(acc==='reasignar'){p.operarios=marcados($('fa'),'op');p.asignados=marcados($('fa'),'env');if(!p.operarios.length&&!p.asignados.length)throw new Error('Elige operarios o un celular de envasado.');}
      if(acc==='cerrar'){p.hechas=Number(v('hechas'));p.nota=v('nota');p.lote=v('lote');if(p.hechas<o.plan&&!p.nota)throw new Error('Escribe por qué queda incompleta.');}
      if(acc==='dictamen'){p.aprobadas=Number(v('apr'));p.motivo=v('mot');if(p.aprobadas>o.hechas)throw new Error('No puede superar lo envasado.');if(p.aprobadas<o.hechas&&!p.motivo)throw new Error('Escribe el motivo del rechazo.');}
      if(acc==='cerrar_o2'){p.o2=v('o2');if(!p.o2)throw new Error('Escribe la O2 para cerrar la orden.');}
      if(acc==='enviar_aprobacion'){p.nota=v('nota');p.items=(o.empaque||[]).map(function(m,i){var x=$('fa').querySelector('[data-ent="'+i+'"]');return {codigo:m.codigo,entregado:Math.max(0,Math.floor(Number(x&&x.value)||0))};});}
    }catch(e){$('ea').textContent=e.message;return;}
    encolar('plantaAccion',p);cerrarModal();render(true);sync();};
}
function vBodega(){
  $('vista').innerHTML='<div class="card"><input id="q" type="search" placeholder="Buscar por nombre o código" value="'+esc(st.q)+'"><div id="res" class="hint" style="margin-top:8px">Cargando bodega 21…</div></div>';
  function pintar(){var inv=st.inv;if(!inv)return;var f=L.buscar(inv.filas,st.q,150);
    $('res').innerHTML='<p class="hint">Corte '+esc(cuando(inv.fecha)||inv.fecha)+' · '+inv.filas.length+' referencias</p><table><tr><th>Producto</th><th class="n">Saldo</th></tr>'+f.map(function(r){return '<tr><td>'+esc(r[1])+'<br><small class="hint">'+esc(r[0])+'</small></td><td class="n">'+esc(r[2])+' '+esc(r[3])+'</td></tr>';}).join('')+'</table>';}
  $('q').oninput=function(){st.q=$('q').value;pintar();};
  if(st.inv&&Date.now()-st.invT<120000)return pintar();
  rpc('plantaInventario',[]).then(function(r){st.inv=r;st.invT=Date.now();if(st.tab==='bodega')pintar();}).catch(function(e){if($('res'))$('res').textContent=e.net?'Sin conexión.':e.message;});
}
function vNueva(){
  var env=datos().envasadores||[];
  $('vista').innerHTML='<div class="card"><form id="fn"><label>Producto</label><input id="q" type="search" placeholder="Buscar producto por nombre o código" autocomplete="off"><div id="lp"></div><div id="sel"></div>'+
    '<label>Unidades a envasar</label><input id="plan" type="number" min="1" step="1" inputmode="numeric" required><label>Fecha programada</label><input id="fecha" type="date" value="'+new Date(Date.now()-5*3600000).toISOString().slice(0,10)+'">'+
    '<label>Herramienta</label><select id="herr"><option value="">—</option>'+(datos().herramientas||[]).map(function(x){return '<option>'+esc(x)+'</option>';}).join('')+'</select>'+
    '<label>Prioridad</label><input id="prio" type="number" min="1" step="1" inputmode="numeric" value="1"><label>Lote / fecha FP</label><input id="lote" maxlength="80">'+
    '<label>Pesos de referencia (mín · óptimo · máx)</label><div style="display:flex;gap:6px"><input id="pmin" type="number" min="0" step="any" placeholder="Mín"><input id="popt" type="number" min="0" step="any" placeholder="Óptimo"><input id="pmax" type="number" min="0" step="any" placeholder="Máx"></div>'+
    '<label>Operarios</label>'+checksOperarios([])+
    '<label>Celular de envasado (opcional: si no eliges, lo ve cualquier envasado)</label>'+(env.length?env.map(function(u){return '<label class="check"><input type="checkbox" name="env" value="'+esc(u)+'">'+esc(u)+'</label>';}).join(''):'<p class="hint">No hay usuarios de envasado activos.</p>')+
    '<label>Observaciones (opcional)</label><input id="nota" maxlength="300"><div id="emp"></div><div class="err" id="en"></div><button class="btn pri full" style="margin-top:12px">Crear orden</button></form></div>';
  var elegido=null;
  function lista(){var c=st.cat;if(!c){$('lp').innerHTML='<p class="hint">Cargando productos…</p>';return;}var f=L.buscar(c.productos,$('q').value,40);
    $('lp').innerHTML=$('q').value.trim()?'<div class="lista">'+(f.length?f.map(function(r,i){return '<button type="button" data-i="'+i+'">'+esc(r[1])+'<small>'+esc(r[0])+(r[2]!==''?' · Saldo B21 '+esc(r[2]):'')+'</small></button>';}).join(''):'<p class="hint" style="padding:10px">Sin coincidencias</p>')+'</div>':'';
    [].forEach.call($('lp').querySelectorAll('[data-i]'),function(b){b.onclick=function(){elegido=f[+b.getAttribute('data-i')];$('q').hidden=true;$('lp').innerHTML='';$('sel').innerHTML='<div class="elegido"><b>'+esc(elegido[1])+'</b><br><small>'+esc(elegido[0])+'</small><br><button type="button" class="btn" id="camb">Cambiar</button></div>';$('camb').onclick=function(){elegido=null;$('sel').innerHTML='';$('q').hidden=false;$('q').focus();};empaque();};});}
  var te;function empaque(){clearTimeout(te);te=setTimeout(function(){if(!$('plan'))return;var n=Number($('plan').value);if(!elegido||!(n>0)){$('emp').innerHTML='';return;}
    $('emp').innerHTML='<p class="hint">Calculando empaque…</p>';rpc('plantaEmpaqueProducto',[{codigo:elegido[0],plan:n}]).then(function(e){if($('emp'))$('emp').innerHTML='<label>Empaque que pedirá a almacén</label>'+tablaEmpaque({empaque:e},false);}).catch(function(){if($('emp'))$('emp').innerHTML='';});},500);}
  $('q').oninput=lista;$('plan').oninput=empaque;lista();activarFiltroOps($('fn'));
  if(!st.cat)rpc('plantaCatalogo',[]).then(function(c){st.cat=c;if(st.tab==='nueva'&&$('lp'))lista();}).catch(function(e){if($('lp'))$('lp').innerHTML='<p class="err">'+esc(e.net?'Sin conexión.':e.message)+'</p>';});
  $('fn').onsubmit=function(ev){ev.preventDefault();var asig=marcados($('fn'),'env'),ops=marcados($('fn'),'op');
    if(!elegido){$('en').textContent='Elige un producto.';return;}if(!asig.length&&!ops.length){$('en').textContent='Elige operarios o un celular de envasado.';return;}
    var pn=function(id){var x=$(id).value;return x===''?null:Number(x);};
    var b=ev.submitter||$('fn').querySelector('button.pri');b.disabled=true;$('en').textContent='';
    var p={id:uid('O'),codigo:elegido[0],producto:elegido[1],plan:Number($('plan').value),fechaProgramada:$('fecha').value,asignados:asig,operarios:ops,herramienta:$('herr').value,prioridad:pn('prio'),lote:$('lote').value.trim(),pesos:{min:pn('pmin'),optimo:pn('popt'),max:pn('pmax')},nota:$('nota').value.trim(),k:uid('K')};
    // Se ve al instante como "Por enviar" y se manda en segundo plano (también sin señal).
    encolar('plantaCrearOrden',p);
    var d=datos(),loc=JSON.parse(JSON.stringify(p));loc.numero='Nueva';loc.estado='Programada';loc.material='Pendiente';loc.creadoEn=new Date().toISOString();loc.empaque=[];
    d.ordenes=[loc].concat(d.ordenes||[]);set(LS.datos,d);toast('Orden enviada.');st.tab='ordenes';render();sync();};
}

// ---------- arranque ----------
$('btnSync').onclick=function(){st.inv=null;st.ver='';sync();};
$('btnSalir').onclick=function(){var n=bandeja().length;if(n&&!confirm('Tienes '+n+' registro(s) sin enviar. Se enviarán cuando vuelvas a ingresar. ¿Salir?'))return;var s=ses();if(s&&s.token)call({a:'logout',token:s.token}).catch(function(){});set(LS.ses,{user:s&&s.user,token:null});st.ver='';render();};
$('modal').onclick=function(e){if(e.target===$('modal'))cerrarModal();};
window.addEventListener('online',function(){sync();});window.addEventListener('offline',estado);
document.addEventListener('visibilitychange',function(){if(!document.hidden){ciclo();revisarVersion();}else{clearTimeout(st.loop);st.loop=null;}});
// Actualización obligatoria, igual que la app de despachos.
var NATIVO=!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform());
function revisarVersion(){if(!NATIVO||!CONFIG.UPDATE_URL||!navigator.onLine)return;
  fetch(CONFIG.UPDATE_URL+'?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json();}).then(function(v){
    if(!(v&&v.apk&&L.vnum(v.apk)>L.vnum(CONFIG.VERSION)&&/^https:\/\/github\.com\//.test(v.url||'')))return;
    $('mbox').innerHTML='<div style="text-align:center;font-size:40px">⬇️</div><h2>Actualiza la app para continuar</h2><p class="hint">Hay una versión nueva ('+esc(v.apk)+'). Tienes la '+esc(CONFIG.VERSION)+'. Lo pendiente no se pierde.</p><a class="btn pri full" style="display:block;text-align:center;text-decoration:none" href="'+esc(v.url)+'" target="_blank" rel="noopener">Descargar e instalar</a>';
    $('modal').hidden=false;$('modal').onclick=null;
  }).catch(function(){});}
revisarVersion();setInterval(revisarVersion,1800000);
render();ciclo();
})();
