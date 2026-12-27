/* Router wire format and offline device profiles. This file can be replaced by a signed UI release. */
(function (g) {
'use strict';
const FILTER='get_ipv4_mac_filter_info', SET='set_ipv4_mac_filter_info';
const SESSION_END='جلسة الراوتر انتهت. سجّل دخول تاني.';
const sessionLoss=(verifyOnly=false)=>new AppError(`${SESSION_END} الراوتر رجّع صفحة الدخول بدل البيانات، يعني الجلسة خلصت.`,true,false,{expired:true,sessionLoss:true,verifyOnly});
const mac=v=>{
 if(typeof v!=='string')return null;
 const raw=v.trim();
 if(/^[a-f0-9]{12}$/i.test(raw))return raw.toUpperCase().match(/.{2}/g).join(':');
 return /^[a-f0-9]{2}([:-][a-f0-9]{2}){5}$/i.test(raw)?raw.replace(/-/g,':').toUpperCase():null;
};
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
class AppError extends Error {constructor(message,auth=false,cancel=false,details={}){super(message);this.auth=auth;this.cancel=cancel;Object.assign(this,details);}}
/** A router reply safe to show: no session id, no token, no password field, bounded length. */
function redactBody(body){
 const text=s(body).slice(0,4000);
 if(/^\s*</.test(text))return '[صفحة HTML]';
 const scrub=v=>{
  if(Array.isArray(v))return v.slice(0,8).map(scrub);
  if(isObj(v)){const out={};for(const [k,x] of Object.entries(v))out[k]=/session|cookie|token|pass|loginpd|sid/i.test(k)?'…':scrub(x);return out;}
  return v;
 };
 try{return JSON.stringify(scrub(JSON.parse(text))).slice(0,600);}
 catch(_){return text.replace(/[0-9A-Fa-f]{24,}/g,'…').slice(0,300);}
}
function replyHint(body){
 const short=s(body).slice(0,4096),parts=[];let payload;
 try{payload=JSON.parse(short);}catch(_){}
 const valid=flag(payload?.session_valid);
 if(valid===false)parts.push('session_valid: 0');
 for(const field of ['result','code','errno','errorCode','status']){
  const value=s(payload?.[field]);if(/^-?\d{1,6}$/.test(value))parts.push(`${field}: ${value}`);
 }
 const known=short.match(/\b(?:unauthori[sz]ed|forbidden|access denied|session expired|session invalid|invalid session|session timeout|login required|not logged in|somebody has already logged in|already logged in|invalid password|incorrect password|duplicate mac|invalid mac|parameter error|invalid parameter|too many rules)\b/i)?.[0];
 if(known)parts.push(known);
 return {text:parts.slice(0,5).join(' · '),invalidSession:valid===false};
}
/** get_allwan_info: wan[] holds one entry per WAN; only the internet one is shown, never the bridged VLAN. */
function wanStatus(root){
 const out={link:null,ip:null,uptime:null,error:null,nat:null};
 const list=Array.isArray(root?.wan)?root.wan.filter(isObj):[];
 if(!list.length)return out;
 const bridged=w=>/bridge/i.test(s(w.ConnectionType))||/bridge/i.test(s(w.ServiceList));
 const internet=list.find(w=>/internet/i.test(s(w.ServiceList))&&!bridged(w))||list.find(w=>!bridged(w));
 if(!internet)return out;
 const status=s(internet.ConnectionStatus).toLowerCase();
 out.link=status==='connected'?'up':status==='disconnected'||status==='down'?'down':status||null;
 const ip=s(internet.ExternalIPAddress).replace(/_point_/g,'.');
 if(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){out.ip=ip;out.nat=privateAddress(ip);}
 const up=n(internet.Uptime);
 if(Number.isFinite(up)&&up>=0)out.uptime=up;
 const err=s(internet.LastConnectionError);
 if(err&&err!=='ERROR_NONE')out.error=err;
 return out;
}
/** Private or carrier-grade address, so the card never calls it a public IP. */
function privateAddress(ip){
 const p=ip.split('.').map(Number);
 if(p[0]===10)return true;
 if(p[0]===172&&p[1]>=16&&p[1]<=31)return true;
 if(p[0]===192&&p[1]===168)return true;
 if(p[0]===100&&p[1]>=64&&p[1]<=127)return true;
 return false;
}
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
 get current(){if(!this.session||this.last===null||this.clock()-this.last>=300000)throw new AppError(SESSION_END,true,false,{expired:true});return this.session;}
 async ask(step,query,post,parse,permit){
  let reply;
  try{reply=await this.wire.request(step,query,post,permit);}catch(err){this.mark(step,'مفيش رد');throw err instanceof AppError?err:new AppError(`الراوتر مردّش عند خطوة ${step}.`);}
  if(reply.status<200||reply.status>=300){
   const hint=replyHint(reply.body),info=`HTTP ${reply.status}${hint.text?' · '+hint.text:''}`;
   const expired=step!=='do_login'&&(reply.status===401||hint.invalidSession);
   this.mark(step,info);if(expired)this.clear();
   throw new AppError(`الراوتر رفض خطوة ${step} (${info}).`,expired,false,{expired,http:reply.status});
  }
  try {
   const b=reply.body.trim();const v=await parse(b);
   const result=Array.isArray(v)?`قائمة (${v.length})`:v?.rows?`الفلتر ${v.enabled?'شغّال':'مقفول'} / ${v.mode} (${v.rows.length})`:`رد مقروء (${reply.body.length} حرف)`;
   this.mark(step,`HTTP ${reply.status} · ${result}`);return v;
  } catch(err){
   if(err instanceof AppError){this.mark(step,`HTTP ${reply.status} · ${err.message}`);throw err;}
   if(step!=='do_login'&&/^\s*</.test(reply.body)){
    this.clear();this.mark(step,`HTTP ${reply.status} · صفحة دخول بدل البيانات`);
    throw sessionLoss();
   }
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
  if(valid===false){this.clear();throw new AppError(`${SESSION_END} (session_valid: 0)`,true,false,{expired:true});}
  if(valid===true&&sid(root.sessionid))this.session=root.sessionid;
 }
 async login(password){
  if(this.wire.login){await this.wire.login();this.session='native';this.last=this.clock();this.verified=true;return;}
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
   await this.ask('do_login',{}, {username:'admin',loginpd:encrypted,port:'0',sessionid:this.session}, b=>{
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
  if(!this.valid)throw new AppError(SESSION_END,true,false,{expired:true});
  await this.ask('is_logined.cgi',{_:String(this.clock())}, {}, b=>{
   if(b.startsWith('{'))this.updateSession(JSON.parse(b));else if(b==='0'||b==='false'){this.clear();throw new AppError(SESSION_END,true,false,{expired:true});}else if(!['', '1', 'true'].includes(b))throw readError();
  });
  await this.get('get_heartbeat',o=>{if(!isObj(o))throw readError();});
 }
 clients(){return this.get('get_lan_status',clients);}
 wan(){return this.get('get_allwan_info',root=>{this.mark('حالة الخط',redactBody(JSON.stringify(root)).slice(0,400));return wanStatus(root);});}
 filter(){return this.get(FILTER,filter);}
 acl(){return this.get('get_wifi_acl_info',acl);}
 async usage(){
  const maybe=async f=>{try{return await f();}catch(e){if(e.auth)throw e;return null;}};
  return {line:await maybe(async()=>line(await this.base())),wifi24:await maybe(()=>this.get('get_wifi_status',radio)),wifi5:await maybe(()=>this.get('get_wifi_status_5G',radio))};
 }
 async change(action,target,preflight,proof,intent={}){
  if(!this.valid)throw new AppError(SESSION_END,true,false,{expired:true});
  const permit=intent.permit||await this.wire.approve(action,target);
  if(!permit)throw new AppError('التغيير اتلغى.',false,true);
  intent.permit=permit;
  const before=await preflight();
  const description={enable:'تشغيل Blacklist',block:'إضافة حظر',unblock:'فك الحظر'}[action];
  this.mark(`MAC · ${description}`,'التطبيق هو اللي بيبني الطلب ويبعته بعد التأكيد.');
  let failure=null,after=null,summary='',wrote=null,replyInfo=null;
  try{
   const reply=await this.wire.write(action,target,permit);
   const b=s(reply?.body).trim(),status=Number(reply?.status);
   wrote=reply?.wrote!==false;replyInfo={status,length:b.length,body:b};
   if(reply?.sent)this.mark('MAC · الطلب المرسل',Object.entries(reply.sent).map(([k,v])=>`${k}=${v}`).join('&').slice(0,300));
   if(reply?.before)this.mark('MAC · الفلتر قبل الإرسال',`مفعّل: ${reply.before.enabled?'أيوه':'لأ'} · الوضع: ${reply.before.mode} · عدد القواعد: ${reply.before.rules}`);
   const hint=replyHint(b);summary=hint.text;
   if(summary)this.mark('MAC · كود الرد',summary);
   if(!(status>=200&&status<300)){
    const expired=status===401||hint.invalidSession;
    this.mark('MAC · رفض',`HTTP ${status}${hint.text?' · '+hint.text:''}`);
    if(expired)this.clear();
    const what={enable:'تشغيل الفلتر',block:'إضافة الحظر',unblock:'فك الحظر'}[action];
    throw new AppError(`الراوتر رفض ${what} (HTTP ${status}${hint.text?' · '+hint.text:''}).`,expired,false,{expired,http:status});
   }
   if(b.startsWith('{')){
    const data=JSON.parse(b);
    this.updateSession(data);
    if(all(data).some(x=>Array.isArray(x.mac_filter_data)))after=filter(data,action==='block'?before:null);
   } else if(/^\s*</.test(b)){
    this.clear();throw sessionLoss(true);
   }
  }catch(err){failure=err;}
  if(failure?.expired)throw failure;
  if(replyInfo)this.mark('MAC · رد الإضافة',`HTTP ${replyInfo.status} · ${replyInfo.length} حرف · ${redactBody(replyInfo.body)}`);
  if(!after&&failure instanceof AppError)throw failure;
  if(!after)try{after=await this.filter();}catch(e){throw new AppError('مقدرتش أتأكد من التغيير بعد الطلب. راجع حالة الحظر قبل ما تعيد المحاولة.',!!e.auth,false,{expired:!!e.expired,verifyOnly:true});}
  if(!proof(after)){
   const absent=action==='block'&&!after.rows.some(r=>r.mac===target);
   this.mark(`MAC · ${description}`,absent?'الجهاز مش موجود في القائمة بعد الطلب.':'القائمة بعد الطلب مطابقتش التغيير.');
   if(absent)throw new AppError(`الحظر ما اتسجلش: الجهاز مش موجود في قائمة الراوتر بعد الطلب.${summary?' رد الراوتر: '+summary+'.':''} التطبيق مش هيكرر الطلب.`);
   throw new AppError(!failure?'التغيير متأكدش في قراءة الراوتر. التطبيق مش هيكرر الطلب.':'الطلب فشل والتغيير متأكدش. التطبيق مش هيكرر الطلب.');
  }
  this.mark(`MAC · ${description}`,'قراءة الراوتر أكدت التغيير.');
  after.wrote=wrote;
  return after;
 }

 async enable(){
  const unchanged=async()=>{const f=await this.filter();if(!canEnable(f))throw new AppError('إعداد الفلتر اتغير أو فيه قواعد قديمة. مفيش تغيير اتبعت.');};
  await unchanged();
  return this.change('enable',null,unchanged,f=>f.enabled&&f.mode==='black'&&!f.rows.length);
 }
 async block(value,intent={}){
  const target=mac(value);if(!target)throw new AppError('عنوان MAC مش صحيح.');
  const before=await this.filter();
  const check=state=>{if(!state.enabled||state.mode!=='black')throw new AppError('شغّل Blacklist الفاضية بنفسك الأول. التطبيق مش هيبدّل وضع الحظر لوحده.');if(state.rows.some(x=>x.mac===target))throw new AppError('الجهاز موجود بالفعل في الفلتر. مفيش تغيير اتبعت.');if(state.rows.length>=128)throw new AppError('قائمة حظر الراوتر مليانة. مفيش تغيير اتبعت.');};
  check(before);
  const verify=async()=>{const f=await this.filter();check(f);if(!same(f.rows,before.rows))throw new AppError('قائمة الفلتر اتغيّرت. حدّثها قبل المحاولة.');return f;};
  return this.change('block',target,verify,
   f=>activeBlocks(f).filter(x=>x.mac===target).length===1&&same(f.rows.filter(x=>x.mac!==target),before.rows),intent);
 }
 async unblock(row,intent={}){
  const before=await this.filter();
  const check=f=>{if(!f.enabled||f.mode!=='black'||activeBlocks(f).filter(x=>rowKey(x)===rowKey(row)).length!==1||f.rows.filter(x=>x.mac===row.mac).length!==1)throw new AppError('القواعد اتغيرت. حدّث القائمة؛ مفيش تغيير اتبعت.');};
  check(before);
  return this.change('unblock',row.mac,async()=>{const f=await this.filter();check(f);if(!same(f.rows,before.rows))throw new AppError('قائمة الفلتر اتغيّرت. حدّثها قبل المحاولة.');},
   f=>f.enabled&&f.mode==='black'&&f.rows.every(x=>x.mac!==row.mac&&x.index!==row.index)&&same(f.rows,before.rows.filter(x=>rowKey(x)!==rowKey(row))),intent);
 }
}
async function recoverWrite(router,write,desired,reauth,notify=()=>{}){
 const intent={};
 try {return {state:await write(intent),already:false};}
 catch(first){
  if(!first?.expired||first.cancel)throw first;
  router.mark('MAC · تجديد الجلسة','هنسجل الدخول مرة واحدة ونراجع حالة الحظر قبل أي كتابة.');
  notify();
  let renewed=false;
  try{renewed=await reauth();}catch(err){throw new AppError(`مقدرناش نجدّد جلسة الراوتر للتغيير ده. ${err instanceof AppError?err.message:''}`,true);}
  if(!renewed)throw new AppError(`${first.message} الباسورد مش محفوظ، سجّل دخول وجرّب التغيير تاني.`,true,false,{expired:true});
  try{
   const fresh=await router.filter();
   if(desired(fresh)){
    router.mark('MAC · تجديد الجلسة','القراءة بتأكد إن الحالة المطلوبة موجودة؛ مفيش طلب جديد اتبعت.');
    return {state:fresh,already:true};
   }
   if(first.verifyOnly)throw new AppError('قراءة الراوتر بعد الدخول ما أكدتش التغيير. التطبيق مش هيكرر كتابة نتيجة طلبها الأول مش معروفة.');
   return {state:await write(intent),already:false};
  }catch(err){
   if(err?.cancel)throw err;
   // The session was just renewed, so only keep the signed-out flag if the router really is out.
   throw new AppError(`بعد تجديد الجلسة مرة واحدة: ${err instanceof AppError?err.message:'التغيير متأكدش.'}`,!router.valid&&!!err?.auth);
  }
 }
}
function size(raw){
 const text=typeof raw==='string'?raw:typeof raw==='number'&&Number.isFinite(raw)?String(raw):null;
 if(text===null||!/^\d{1,15}$/.test(text))return null;
 const bytes=BigInt(text),mb=Number(bytes)/1e6;
 if(Number(mb.toFixed(1))<1000)return {value:mb.toFixed(1),unit:'ميجابايت',text:`${mb.toFixed(1)} ميجابايت`,bytes:text};
 const gb=mb/1000;
 return {value:gb.toFixed(2),unit:'جيجابايت',text:`${gb.toFixed(2)} جيجابايت`,bytes:text};
}
function macRegistry(address,oui){
 const id=mac(address);const first=id?parseInt(id.slice(0,2),16):null,localAddress=first!==null&&!!(first&2);
 let vendor=id&&!(first&3)?oui.get(id.replace(/:/g,'').slice(0,6))||null:null;
 if(vendor&&/^(private|ieee registration authority)$/i.test(vendor))vendor=null;
 return {vendor,localAddress};
}
function parseOui(text){const map=new Map();for(const line of text.split('\n'))if(/^[A-F0-9]{6}\t./.test(line))map.set(line.slice(0,6),line.slice(7));return map;}

/* ---- Demo router: a fake firmware that lives entirely in this file. ----
   It answers the same steps as the real router so the whole flow can be exercised
   without one. It is never the default and it never calls the native transport:
   the controller builds a Router with this wire instead of the native one, and it
   refuses every other native command while demo mode is on. */
const DEMO_PASSWORD='demo';
const DEMO_IDENTITY={board:'DEMO-BOARD-1',mac:'02:00:00:00:00:01',model:'Demo-Router',firmware:'v0.0-demo',profile:'DemoAesKey123456'};
const demoClients=()=>[
 {MACAddress:'02:11:22:33:44:55',IPAddress:'192_point_168_point_1_point_2',HostName:'DEMO-Phone',AccessType:'5G',InterfaceType:'802.11',Active:'1',ClientUpTime:'13800',rssi:'-47',UpSpeed:'17',DownSpeed:'0'},
 {MACAddress:'00:9E:C8:00:00:00',IPAddress:'192_point_168_point_1_point_3',HostName:'DEMO-Laptop',InterfaceType:'802.3',Active:'1',ClientUpTime:'90500',UpSpeed:'7',DownSpeed:'6'},
 {MACAddress:'3C:5A:B4:00:00:07',IPAddress:'192_point_168_point_1_point_7',HostName:'DEMO-Tablet',AccessType:'2.4G',InterfaceType:'802.11',Active:'1',ClientUpTime:'600',rssi:'-63',UpSpeed:'0',DownSpeed:'0'},
 {MACAddress:'02:9E:C8:00:00:0C',IPAddress:'192_point_168_point_1_point_9',HostName:'DEMO-TV',InterfaceType:'802.3',Active:'0',ClientUpTime:'0',UpSpeed:'0',DownSpeed:'0'}
];
class DemoWire{
 constructor(cryptoRef){
  this.crypto=cryptoRef||g.crypto;
  this.faults={loginPage:false,unauthorized:false,malformed:false,delay:false,drop:false};
  this.state={enabled:false,mode:'black',rows:[]};
  this.clients=demoClients();
  this.challenge='';this.sessions=0;this.calls=0;this.delayMs=4000;this.loginDelayMs=600;
 }
 arm(name){if(name in this.faults)this.faults[name]=true;}
 disarmAll(){for(const k of Object.keys(this.faults))this.faults[k]=false;}
 get armed(){return Object.keys(this.faults).filter(k=>this.faults[k]);}
 async approve(){return 'demo-permit';}
 async fault(){
  if(this.faults.delay){this.faults.delay=false;await new Promise(r=>setTimeout(r,this.delayMs));}
  const armed=this.armed.find(k=>k!=='delay');
  if(!armed)return null;
  this.faults[armed]=false;
  if(armed==='drop')throw new Error('demo transport');
  if(armed==='loginPage')return {status:200,body:'<!doctype html><html><head><title>login</title></head><body></body></html>'};
  if(armed==='unauthorized')return {status:401,body:JSON.stringify({session_valid:0,message:'Unauthorized'})};
  return {status:200,body:'{"ipv4_mac_filter_info":{"MACFEnable":"x","mac_filter_data":"broken"}}'};
 }
 filterBody(){
  return JSON.stringify({ipv4_mac_filter_info:{MACFEnable:this.state.enabled?'1':'0',MACFMode:this.state.mode,
   mac_filter_data:this.state.rows.map(r=>({ipv4_mac_filter_index:r.index,MAC:r.mac,Enable:r.enabled?'1':'0',MACFmode:r.schedule}))}});
 }
 async write(action,target,permit){
  if(permit!=='demo-permit')throw new AppError('التغيير مش متأكد منه أو تأكيده انتهى. مفيش تغيير اتبعت.');
  const address=action==='enable'?null:mac(target);
  if(action==='enable'){if(target)throw new AppError('نوع التغيير مش مدعوم.');}
  else if(!address)throw new AppError('عنوان الجهاز مش صحيح.');
  const armed=await this.fault();
  if(armed)return armed;
  if(this.state.mode!=='black')throw new AppError('فلتر الراوتر مش في وضع Blacklist. مفيش تغيير اتبعت.');
  if(action==='enable'){
   if(this.state.enabled||this.state.rows.length)throw new AppError('إعداد الفلتر اتغير. مفيش تغيير اتبعت.');
   this.state.enabled=true;return {status:200,body:this.filterBody(),wrote:true};
  }
  if(action==='block'){
   if(!this.state.enabled)throw new AppError('Blacklist مقفولة. شغّلها الأول.');
   if(this.state.rows.some(r=>r.mac===address))return {status:200,body:this.filterBody(),wrote:false};
   this.state.rows=[...this.state.rows,{index:String(1+this.state.rows.reduce((m,r)=>Math.max(m,+r.index||0),0)),mac:address,enabled:true,schedule:'whiteorblack'}];
   return {status:200,body:this.filterBody(),wrote:true};
  }
  if(!this.state.rows.some(r=>r.mac===address))return {status:200,body:this.filterBody(),wrote:false};
  this.state.rows=this.state.rows.filter(r=>r.mac!==address);
  return {status:200,body:this.filterBody(),wrote:true};
 }
 async request(step,query,post){
  this.calls++;
  if(this.faults.delay){this.faults.delay=false;await new Promise(r=>setTimeout(r,this.delayMs));}
  if(step===FILTER){const armed=await this.fault();if(armed)return armed;}
  const ok=body=>({status:200,body:JSON.stringify(body)});
  if(step==='get_br_ma')return {status:200,body:DEMO_IDENTITY.board};
  if(step==='get_refresh_sessionid')return ok({sessionid:'demo-'+String(++this.sessions)+'-session'});
  if(step==='get_acs_random'){this.challenge='AAAAAA'+DEMO_IDENTITY.profile+'ZZZZZZZ';return ok({acsRandom:this.challenge,sessionid:'demo-'+this.sessions+'-challenge'});}
  if(step==='do_login'){
   if(this.loginDelayMs)await new Promise(r=>setTimeout(r,this.loginDelayMs));
   const hex=s(post?.loginpd),right=await this.checkPassword(hex);
   return ok(right?{session_valid:1,sessionid:'demo-'+this.sessions+'-login'}:{session_valid:0});
  }
  if(step==='get_base_info')return ok({ModelName:DEMO_IDENTITY.model,SoftwareVersion:DEMO_IDENTITY.firmware,brmac:DEMO_IDENTITY.mac,ponBytesSent:'53131445230',ponBytesReceived:'1828286442'});
  if(step==='is_logined.cgi')return {status:200,body:'1'};
  if(step==='get_heartbeat')return ok({session_valid:1});
  if(step==='get_allwan_info')return ok({wan:[{ServiceList:'TR069,INTERNET',ConnectionType:'PPPoE_Routed',ConnectionStatus:'Connected',ExternalIPAddress:'203_point_0_point_113_point_45',Uptime:'86400',LastConnectionError:'ERROR_NONE',Enable:'1'},{ServiceList:'TR069',ConnectionType:'Bridge',ConnectionStatus:'Connected',ExternalIPAddress:'0_point_0_point_0_point_0',Uptime:'86400',LastConnectionError:'ERROR_NONE'}]});
  if(step==='get_lan_status')return ok({lan_status:{lan_port_num:4,max_lan_host_num:64,data:this.clients}});
  if(step===FILTER)return ok({ipv4_mac_filter_info:{MACFEnable:this.state.enabled?'1':'0',MACFMode:this.state.mode,mac_filter_data:this.state.rows.map(r=>({ipv4_mac_filter_index:r.index,MAC:r.mac,Enable:r.enabled?'1':'0',MACFmode:r.schedule}))}});
  if(step==='get_wifi_acl_info')return ok({wifi_acl_mode:'0',wifi_acl_data_black:[],wifi_acl_data_white:[]});
  if(step==='get_wifi_status')return ok({wifi_status:[{BSSID:'02:11:22:33:44:51',Enable:'1',TotalBytesSent:'18484026316',TotalBytesReceived:'1828286442'}]});
  if(step==='get_wifi_status_5G')return ok({wifi_status5g:[{BSSID:'02:11:22:33:44:52',Enable:'1',TotalBytesSent:'36652605199',TotalBytesReceived:'5831972729'}]});
  return ok({result:'1',message:'unsupported step in demo'});
 }
 async checkPassword(hex){
  try{
   if(!/^[0-9A-F]+$/.test(hex)||!this.crypto?.subtle)return false;
   const material=new TextEncoder().encode(derive(this.challenge));
   if(material.length!==16)return false;
   const cipher=new Uint8Array(hex.match(/.{2}/g).map(h=>parseInt(h,16)));
   const key=await this.crypto.subtle.importKey('raw',material,'AES-CBC',false,['decrypt']);
   const plain=new Uint8Array(await this.crypto.subtle.decrypt({name:'AES-CBC',iv:material},key,cipher));
   return new TextDecoder().decode(plain)===DEMO_PASSWORD;
  }catch(_){return false;}
 }
}

const exp={AppError,Router,DemoWire,redactBody,wanStatus,privateAddress,DEMO_IDENTITY,DEMO_PASSWORD,activeBlocks,canEnable,mac,clients,filter,acl,radio,line,size,encrypt,macRegistry,parseOui,replyHint,recoverWrite};
if(typeof module!=='undefined'&&module.exports)module.exports=exp;else g.RouterProtocol=exp;
})(globalThis);
