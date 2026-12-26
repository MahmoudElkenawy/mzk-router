/* Router wire format and offline device profiles. This file can be replaced by a signed UI release. */
(function (g) {
'use strict';
const FILTER='get_ipv4_mac_filter_info', SET='set_ipv4_mac_filter_info';
const SESSION_END='جلسة الراوتر انتهت. سجّل دخول تاني.';
const mac=v=>typeof v==='string'&&/^[a-f0-9]{2}([:-][a-f0-9]{2}){5}$/i.test(v.trim())?v.trim().replace(/-/g,':').toUpperCase():null;
const flag=v=>['true','1','on','yes','enable','enabled'].includes(String(v).toLowerCase())?true:['false','0','off','no','disable','disabled'].includes(String(v).toLowerCase())?false:null;
const sid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{6,128}$/.test(v)?v:null;
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const n=v=>v===null||v===undefined||v===''?null:Number.isFinite(+v)?+v:null;
const s=v=>v===undefined||v===null?'':String(v);
const readError=()=>new Error('unexpected reply');
function all(root,d=0) {
 if(d>12)throw readError();
 if(Array.isArray(root))return root.flatMap(o=>all(o,d+1));
 if(isObj(root))return [root,...Object.values(root).flatMap(o=>all(o,d+1))];
 return [];
}
function one(items) {if(items.length!==1)throw readError();return items[0];}
function derive(challenge){return typeof challenge==='string'&&challenge.length>=13?challenge.slice(6,-7):'';}
async function encrypt(password,challenge,crypto=g.crypto) {
 const te=new TextEncoder(), material=te.encode(derive(challenge)), plain=te.encode(password);
 try {
  if(material.length!==16||!crypto?.subtle) throw new AppError('تشفير تسجيل الدخول مش متاح. حدّث Android System WebView وجرّب تاني.');
  const key=await crypto.subtle.importKey('raw',material,'AES-CBC',false,['encrypt']);
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv:material},key,plain));
  return Array.from(cipher,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
 } finally {material.fill(0);plain.fill(0);}
}
class AppError extends Error {constructor(message,auth=false,cancel=false){super(message);this.auth=auth;this.cancel=cancel;}}
function clients(root){
 let list=Array.isArray(root)?root:root?.lan_status?.data;
 if(!Array.isArray(list)) {
  const names=new Set(['lan_status','lan_status_data','dhcp_user_list','host_list','clients','hosts']);
  const found=all(root).flatMap(o=>Object.entries(o).filter(([k,v])=>Array.isArray(v)&&(v.length?v.every(x=>isObj(x)&&mac(x.MACAddress)&&(x.IPAddress!==undefined||x.HostName!==undefined)):names.has(k))).map(x=>x[1]));
  list=one(found);
 }
 return list.map(r=>{
  const address=mac(r.MACAddress); if(!address)throw readError();
  const iface=s(r.InterfaceType||r.Layer2Interface).trim(),access=s(r.AccessType).trim();
  const type=['2.4G','5G'].includes(access)?`Wi-Fi ${access}`:/(^802\.11$|wlan|wifi|wireless)/i.test(iface)?'Wi-Fi':/(^802\.3$|eth|lan|cable)/i.test(iface)?'كابل':iface||'مش معروف';
  return {mac:address,ip:s(r.IPAddress).replace(/_point_/g,'.'),name:s(r.HostName).slice(0,100),type,active:flag(r.Active),uptime:n(r.ClientUpTime),signal:n(r.rssi),up:n(r.UpSpeed),down:n(r.DownSpeed)};
 });
}
function filter(root,known=null){
 const o=one(all(root).filter(x=>Array.isArray(x.mac_filter_data)&&(known||x.MACFEnable!==undefined&&x.MACFMode!==undefined)));
 const enabled=o.MACFEnable===undefined?known?.enabled:flag(o.MACFEnable),mode=s(o.MACFMode??known?.mode).toLowerCase();
 if(typeof enabled!=='boolean'||!['black','white','timelimit'].includes(mode))throw readError();
 const ids=new Set(),rows=o.mac_filter_data.map(x=>{
  const index=s(x.ipv4_mac_filter_index), address=mac(x.MAC), active=flag(x.Enable??x.enable);
  if(!/^\d{1,6}$/.test(index)||!address||active===null||ids.has(index))throw readError();
  ids.add(index);return {index,mac:address,enabled:active,schedule:s(x.MACFmode??'whiteorblack').toLowerCase()};
 });
 return {enabled,mode,rows};
}
function acl(root){const o=one(all(root).filter(x=>x.wifi_acl_mode!==undefined));if(!['0','1','2'].includes(s(o.wifi_acl_mode))||!Array.isArray(o.wifi_acl_data_black)||!Array.isArray(o.wifi_acl_data_white))throw readError();return {mode:s(o.wifi_acl_mode),black:o.wifi_acl_data_black.length,white:o.wifi_acl_data_white.length};}
function activeBlocks(state){return state?.enabled&&state.mode==='black'?state.rows.filter(r=>r.enabled&&r.schedule==='whiteorblack'):[];}
function canEnable(state){return !!state&&!state.enabled&&state.mode==='black'&&state.rows.length===0;}
function count(o,key){const v=s(o[key]);if(!/^\d+$/.test(v))throw readError();return BigInt(v);}
function line(o){return {sent:count(o,'ponBytesSent').toString(),received:count(o,'ponBytesReceived').toString()};}
function radio(root){
 const source=root?.wifi_status??root?.wifi_status5g;
 if(!Array.isArray(source)){
  const o=one(all(root).filter(x=>x.TotalBytesSent!==undefined&&x.TotalBytesReceived!==undefined));
  return {sent:count(o,'TotalBytesSent').toString(),received:count(o,'TotalBytesReceived').toString()};
 }
 if(!source.length)throw readError();
 let sent=0n,received=0n;const ids=new Set();
 for(const o of source){
  const S=count(o,'TotalBytesSent'),R=count(o,'TotalBytesReceived');
  if(flag(o.Enable)!==false||S!==0n||R!==0n){const id=mac(o.BSSID);if(!id||ids.has(id))throw readError();ids.add(id);}
  sent+=S;received+=R;
 }
 return {sent:sent.toString(),received:received.toString()};
}
const rowKey=r=>[r.index,r.mac,r.enabled,r.schedule].join('|');
const same=(left,right)=>{const a=left.map(rowKey).sort(),b=right.map(rowKey).sort();return a.length===b.length&&a.every((key,i)=>key===b[i]);};
class Router {
 constructor(wire,identity,clock=()=>Date.now(),crypto=g.crypto){this.wire=wire;this.identity=identity;this.clock=clock;this.crypto=crypto;this.clear();this.trace=[];}
 clear(){this.session=null;this.last=null;this.verified=false;}
 get valid(){return !!this.verified&&!!this.session&&this.clock()-this.last<300000;}
 mark(step,result){if(this.trace.length>=36)this.trace.shift();this.trace.push({step,result});}
 get current(){if(!this.session||this.last===null||this.clock()-this.last>=300000)throw new AppError(SESSION_END,true);return this.session;}
 async ask(step,query,post,parse,permit){
  let reply;
  try{reply=await this.wire.request(step,query,post,permit);}catch(err){this.mark(step,'مفيش رد');throw err instanceof AppError?err:new AppError(`الراوتر مردّش عند خطوة ${step}.`);}
  if(reply.status<200||reply.status>=300){this.mark(step,`HTTP ${reply.status}`);throw new AppError(`الراوتر رفض خطوة ${step} (HTTP ${reply.status}).`,[401,403].includes(reply.status));}
  try {
   const b=reply.body.trim();const v=await parse(b);
   const result=Array.isArray(v)?`قائمة (${v.length})`:v?.rows?`الفلتر ${v.enabled?'شغّال':'مقفول'} / ${v.mode} (${v.rows.length})`:`رد مقروء (${reply.body.length} حرف)`;
   this.mark(step,`HTTP ${reply.status} · ${result}`);return v;
  } catch(err){
   if(err instanceof AppError){this.mark(step,`HTTP ${reply.status} · ${err.message}`);throw err;}
   this.mark(step,`HTTP ${reply.status} · شكل الرد مش متوقع (${reply.body.length} حرف)`);
   throw new AppError(`الرد في خطوة ${step} شكله مختلف. افتح «اختبر الاتصال».`);
  }
 }
 async probe(){
  return this.ask('get_br_ma',{},null,body=>{
   if(body===this.identity.board||mac(body.replace(/^['"]|['"]$/g,''))===this.identity.mac)return;
   try {if(all(JSON.parse(body)).some(o=>['get_br_ma','brmac','br_ma','br_mac','BRMAC','brMac','MACAddress'].some(k=>mac(o[k])===this.identity.mac)))return;}catch(_){}
   throw new AppError(`رد الراوتر قبل الدخول مش مطابق لراوتر البيت (${body.length} حرف). مفيش تسجيل دخول اتبعت.`);
  });
 }
 updateSession(root){
  if(!isObj(root))return;
  const valid=flag(root.session_valid);
  if(valid===false){this.clear();throw new AppError(SESSION_END,true);}
  if(valid===true&&sid(root.sessionid))this.session=root.sessionid;
 }
 async login(password){
  this.clear();await this.probe();
  try {
   this.session=await this.ask('get_refresh_sessionid',{},null,b=>{let raw;try{const j=JSON.parse(b);raw=isObj(j)?j.sessionid:j;}catch(_){raw=b.replace(/^['"]|['"]$/g,'');}const v=sid(raw);if(!v)throw new AppError('الراوتر مرجّعش رقم جلسة مفهوم.');return v;});
   const challenge=await this.ask('get_acs_random',{},null,b=>{
    const parsed=JSON.parse(b),value=s(parsed.acsRandom),key=derive(value),len=new TextEncoder().encode(key).length;
    if(sid(parsed.sessionid))this.session=parsed.sessionid;
    this.mark('acsRandom · الطول',`التحدي: ${value.length} حرف · مفتاح AES: ${len} بايت`);
    if(value.length!==29||len!==16)throw new AppError('الراوتر رجّع تحدّي دخول بطول مختلف. الباسورد متبعتش.');
    if(key!==this.identity.profile)throw new AppError('شكل تحدّي الدخول اتغيّر عن النسخة المعروفة. الباسورد متبعتش.');
    return value;
   });
   const encrypted=await encrypt(password,challenge,this.crypto);
   await this.ask('do_login',{}, {username:'admin',loginpd:encrypted,port:'0',sessionid:this.session,ajaxmethod:'do_login'}, b=>{
    if(b.startsWith('<'))throw new AppError(/login|password/i.test(b)?'الراوتر رجّع صفحة الدخول. اتأكد من الباسورد واقفل صفحة الراوتر لو مفتوحة.':'الراوتر رجّع صفحة HTML بدل رد تسجيل الدخول.',true);
    const o=JSON.parse(b);
    if(flag(o.session_valid)===false)throw new AppError('الراوتر رفض الدخول. اتأكد من الباسورد واقفل صفحة الراوتر لو مفتوحة.',true);
    if(sid(o.sessionid))this.session=o.sessionid;
   });
   this.last=this.clock();await this.base();this.verified=true;
  }catch(err){this.clear();throw err;}
 }
 async get(step,parse){void this.current;return this.ask(step,{_:String(this.clock())},null,b=>{const o=JSON.parse(b);this.updateSession(o);const result=parse(o);this.last=this.clock();return result;});}
 async base(){return this.get('get_base_info',root=>{
  const found=all(root).filter(o=>o.ModelName!==undefined&&o.brmac!==undefined);
  const o=found.length===1?found[0]:null;
  if(!o||o.ModelName!==this.identity.model||mac(o.brmac)!==this.identity.mac||o.SoftwareVersion!==this.identity.firmware){this.clear();throw new AppError('بيانات الراوتر بعد الدخول مطابقتش الجهاز المحدد، أو تسجيل الدخول متمش.',true);}
  return o;
 });}
 async heartbeat(){
  if(!this.valid)throw new AppError(SESSION_END,true);
  await this.ask('is_logined.cgi',{_:String(this.clock())}, {}, b=>{
   if(b.startsWith('{'))this.updateSession(JSON.parse(b));else if(b==='0'||b==='false'){this.clear();throw new AppError(SESSION_END,true);}else if(!['', '1', 'true'].includes(b))throw readError();
  });
  await this.get('get_heartbeat',o=>{if(!isObj(o))throw readError();});
 }
 clients(){return this.get('get_lan_status',clients);}
 filter(){return this.get(FILTER,filter);}
 acl(){return this.get('get_wifi_acl_info',acl);}
 async usage(){
  const maybe=async f=>{try{return await f();}catch(e){if(e.auth)throw e;return null;}};
  return {line:await maybe(async()=>line(await this.base())),wifi24:await maybe(()=>this.get('get_wifi_status',radio)),wifi5:await maybe(()=>this.get('get_wifi_status_5G',radio))};
 }
 async change(action,target,fields,preflight,proof){
  if(!this.valid)throw new AppError(SESSION_END,true);
  const permit=await this.wire.approve(action,target,fields);
  if(!permit)throw new AppError('التغيير اتلغى.',false,true);
  const before=await preflight();
  const description={enable:'تشغيل Blacklist',block:'إضافة حظر',unblock:'فك الحظر'}[action];
  this.mark(`MAC · ${description}`,'اتأكد الطلب قبل الإرسال.');
  void this.current;const form={...fields};
  let failure=null,after=null;
  try{after=await this.ask(SET,{_:String(this.clock())},form,b=>{
   if(!b.startsWith('{'))return null;
   const data=JSON.parse(b);this.updateSession(data);
   const fields=['result','code','errno','errorCode','status'].map(k=>[k,String(data[k]??'')]).filter(([,v])=>/^-?\d{1,6}$/.test(v));
   if(fields.length)this.mark('MAC · كود الرد',fields.map(([k,v])=>`${k}: ${v}`).join(' · '));
   if(!all(data).some(x=>Array.isArray(x.mac_filter_data)))return null;
   return filter(data,action==='block'?before:null);
  },permit);}catch(err){failure=err;}
  if(action==='block'&&!after){
   this.mark('MAC · قراءة رد الإضافة','الرد مفيهوش قائمة حظر نقدر نراجعها.');
   if(failure?.auth)throw failure;
   throw new AppError('مقدرتش أتأكد من الحظر: رد الإضافة مفيهوش قائمة نقدر نراجعها. التطبيق مش هيكرر الطلب.');
  }
  if(!after)try{after=await this.filter();}catch(e){throw new AppError('مقدرتش أتأكد من التغيير بعد الطلب. راجع حالة الحظر قبل ما تعيد المحاولة.',!!e.auth);}
  if(!proof(after)){
   const absent=action==='block'&&!after.rows.some(r=>r.mac===target);
   this.mark(`MAC · ${description}`,absent?'الجهاز مش موجود في القائمة بعد الطلب.':'القائمة بعد الطلب مطابقتش التغيير.');
   if(absent)throw new AppError('الحظر ما اتسجلش: الجهاز مش موجود في قائمة الراوتر بعد الطلب. التطبيق مش هيكرر الطلب.');
   throw new AppError(!failure?'التغيير متأكدش في قراءة الراوتر. التطبيق مش هيكرر الطلب.':'الطلب فشل والتغيير متأكدش. التطبيق مش هيكرر الطلب.');
  }
  this.mark(`MAC · ${description}`,'قراءة الراوتر أكدت التغيير.');
  return after;
 }
 async enable(){
  const unchanged=async()=>{const f=await this.filter();if(!canEnable(f))throw new AppError('إعداد الفلتر اتغير أو فيه قواعد قديمة. مفيش تغيير اتبعت.');};
  await unchanged();
  return this.change('enable',null,{action:'enable',ipv4_mac_filter_enable:'1',ipv4_mac_filter_mode:'black'},unchanged,f=>f.enabled&&f.mode==='black'&&!f.rows.length);
 }
 async block(value){
  const target=mac(value);if(!target)throw new AppError('عنوان MAC مش صحيح.');
  const before=await this.filter();
  const check=state=>{if(!state.enabled||state.mode!=='black')throw new AppError('شغّل Blacklist الفاضية بنفسك الأول. التطبيق مش هيبدّل وضع الحظر لوحده.');if(state.rows.some(x=>x.mac===target))throw new AppError('الجهاز موجود بالفعل في الفلتر. مفيش تغيير اتبعت.');if(state.rows.length>=128)throw new AppError('قائمة حظر الراوتر مليانة. مفيش تغيير اتبعت.');};
  check(before);
  const verify=async()=>{const f=await this.filter();check(f);if(!same(f.rows,before.rows))throw new AppError('قائمة الفلتر اتغيّرت. حدّثها قبل المحاولة.');return f;};
  return this.change('block',target,{action:'add',MAC:target,Enable:'1'},verify,
   f=>activeBlocks(f).filter(x=>x.mac===target).length===1&&same(f.rows.filter(x=>x.mac!==target),before.rows));
 }
 async unblock(row){
  const before=await this.filter();
  const check=f=>{if(!f.enabled||f.mode!=='black'||activeBlocks(f).filter(x=>rowKey(x)===rowKey(row)).length!==1||f.rows.filter(x=>x.mac===row.mac).length!==1)throw new AppError('القواعد اتغيرت. حدّث القائمة؛ مفيش تغيير اتبعت.');};
  check(before);
  return this.change('unblock',row.mac,{action:'delete',ipv4_mac_filter_index:row.index},async()=>{const f=await this.filter();check(f);if(!same(f.rows,before.rows))throw new AppError('قائمة الفلتر اتغيّرت. حدّثها قبل المحاولة.');},
   f=>f.enabled&&f.mode==='black'&&f.rows.every(x=>x.mac!==row.mac&&x.index!==row.index)&&same(f.rows,before.rows.filter(x=>rowKey(x)!==rowKey(row))));
 }
}
function macRegistry(address,oui){
 const id=mac(address);const first=id?parseInt(id.slice(0,2),16):null,localAddress=first!==null&&!!(first&2);
 let vendor=id&&!(first&3)?oui.get(id.replace(/:/g,'').slice(0,6))||null:null;
 if(vendor&&/^(private|ieee registration authority)$/i.test(vendor))vendor=null;
 return {vendor,localAddress};
}
function parseOui(text){const map=new Map();for(const line of text.split('\n'))if(/^[A-F0-9]{6}\t./.test(line))map.set(line.slice(0,6),line.slice(7));return map;}
const exp={AppError,Router,activeBlocks,canEnable,mac,clients,filter,acl,radio,line,encrypt,macRegistry,parseOui};
if(typeof module!=='undefined'&&module.exports)module.exports=exp;else g.RouterProtocol=exp;
})(globalThis);
