/* Foreground state and native capability binding. Router protocol and presentation stay replaceable. */
(function (g) {
'use strict';
if(!g.NativeRouter||!g.RouterProtocol)return;
const N=g.NativeRouter,P=g.RouterProtocol;
const pending=new Map();let seq=0;
function invoke(cmd,data={},timeout=32000){
 if(model.demo&&cmd!=='approve'&&cmd!=='demoCertificate')return Promise.reject(new P.AppError('وضع تجريبي: التطبيق مش بيبعت أي طلب لبرّه.'));
 return new Promise((resolve,reject)=>{
 const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new P.AppError('الخطوة طولت. شوف نتيجة الاختبار قبل ما تجرّب تاني.'));},timeout);
 pending.set(id,{resolve,reject,timer});
 try{N.invoke(id,cmd,JSON.stringify(data));}catch(_){clearTimeout(timer);pending.delete(id);reject(new P.AppError('الاتصال الداخلي بالتطبيق مكملش.'));}
});}
g.routerNativeReply=function(id,raw){
 const job=pending.get(id);if(!job)return;pending.delete(id);clearTimeout(job.timer);
 try {const data=JSON.parse(raw);if(data.error)job.reject(new P.AppError(data.error,!!data.auth));else job.resolve(data);}
 catch(_){job.reject(new P.AppError('الرد الداخلي مش مفهوم.'));}
};
const wire={login:()=>invoke('signIn',{},180000),
 request:(op,query,post,permit)=>invoke('request',{op,query,post,permit}),
 write:(action,mac,permit)=>invoke('write',{action,mac,permit}),
 approve:async(action,target)=>(await invoke('approve',{action,target},180000)).permit};
const model={demo:false,demoWire:null,checked:false,router:null,certificate:'',diagnostics:[],clients:[],filter:null,usage:null,phoneIps:[],self:null,history:{},oui:new Map(),saved:false,canForget:false,atHome:null,usageDays:{},device:null,line:null,build:null,bridge:null,selected:'devices',busy:false,foreground:true,lastPulse:0,lastUsage:0};
const SAMPLE_MS=30000;
let ouiLoad;
function loadOui(){if(!ouiLoad)ouiLoad=fetch('oui-map.tsv.gz',{cache:'no-store'}).then(r=>r.ok?r.text():Promise.reject()).then(s=>{model.oui=P.parseOui(s);}).catch(()=>{});return ouiLoad;}
function send(event,data={}){g.routerEvent?.(JSON.stringify({event,data}));}
function show(message='',error=false){
 const router=model.router,filter=model.filter;
 const known=Object.fromEntries(model.clients.map(c=>[c.mac,c.name]));
 const candidates=model.clients.filter(c=>c.active!==false&&model.phoneIps.includes(c.ip));
 const rank=c=>c.active===false?0:(Number(c.up)>0||Number(c.down)>0)?2:1;
 const mapped=model.clients.map(c=>{
  const phone=candidates.length===1&&candidates[0]===c;
  const own=phone?ownProfile(model.self):null;
  return {...c,...P.macRegistry(c.mac,model.oui),...own,phone,activity:rank(c)};
 });
 const clients=mapped.slice().sort((a,b)=>b.activity-a.activity||String(a.name||'').localeCompare(String(b.name||'')));
 const blocked=P.activeBlocks(filter).map(r=>{
  const h=historyFor(r.mac),ours=h.index!==null&&h.index===r.index;
  return {mac:r.mac,name:known[r.mac]||'',index:r.index,ours,date:ours?lastEvent(h,'block')?.date??null:null,events:h.events.slice(-6)};
 });
 const history=Object.fromEntries(Object.entries(model.history).map(([mac,h])=>[mac,historyFor(mac).events.slice(-6)]));
 send('state',{message,error,checked:model.checked,signedIn:!!router?.valid,saved:model.saved,canForget:model.canForget,atHome:model.atHome,certificate:model.certificate,clients,blocked,
  trace:router?.trace||model.diagnostics,mode:filter?.mode||'',filterEnabled:!!filter?.enabled,canEnable:P.canEnable(filter),
  canBlock:!!filter?.enabled&&filter?.mode==='black',knownRules:filter?.rows.map(r=>r.mac)||[],history,
  rules:filter?.rows.map(r=>({mac:r.mac,index:r.index,enabled:r.enabled,ours:historyFor(r.mac).index===r.index&&historyFor(r.mac).index!==null}))||[],
  usage:{...model.usage,available:!!model.usage,rateKnown:false,estimates:[],text:sizedUsage(model.usage)},
  usageDays:model.usageDays,device:model.device,line:model.line,build:model.build,bridge:model.bridge,
  demo:model.demo,demoFaults:model.demoWire?{...model.demoWire.faults}:null});
}
function sizedUsage(usage){
 const one=part=>part?{sent:P.size(part.sent),received:P.size(part.received)}:null;
 return usage?{line:one(usage.line),wifi24:one(usage.wifi24),wifi5:one(usage.wifi5)}:null;
}
function clearSession(){model.router?.clear();model.filter=null;model.clients=[];model.usage=null;}
function ownProfile(self){
 if(!self||typeof self.model!=='string'||!self.model.trim())return null;
 const isTv=self.uiMode===4,isPhone=!isTv&&!!self.telephony&&self.widthDp>0&&self.widthDp<600;
 return {deviceIcon:isTv?'tv':isPhone?'phone':'android',deviceKind:isTv?'تلفزيون':isPhone?'موبايل':'جهاز Android',
  model:self.model.trim().slice(0,100),modelSource:'Android نفسه',reason:'الموديل من نظام الجهاز اللي عليه التطبيق.'};
}
async function run(work,progress=true){
 if(model.busy||!model.foreground)return;
 model.busy=true;if(progress)send('busy');
 try{const message=await work();show(message||'');}
 catch(e){
  if(e?.auth){clearSession();if(/شهادة|شبكة الواي فاي|واي فاي البيت/.test(e.message)){model.checked=false;model.certificate='';}}
  const msg=e instanceof P.AppError?e.message:'الخطوة مكملتش. افتح «اختبر الاتصال» وشوف آخر خطوة رد عليها الراوتر.';
  show(msg,!e?.cancel);
 }finally{model.busy=false;}
}
function go(work,progress=true){void run(work,progress);}
function current(){if(!model.router?.valid)throw new P.AppError('جلسة الراوتر انتهت. سجّل دخول تاني.',true);return model.router;}
function historyFor(mac){
 const raw=model.history[mac];
 if(!raw)return {index:null,events:[]};
 if(Array.isArray(raw.events))return {index:raw.index??null,events:raw.events.filter(e=>e&&(e.action==='block'||e.action==='unblock')&&Number(e.date)>0).slice(-20)};
 const legacy=Number(raw.date)>0?[{action:'block',date:Number(raw.date)}]:[];
 return {index:raw.index??null,events:legacy};
}
function lastEvent(h,action){const list=h.events.filter(e=>e.action===action);return list.length?list[list.length-1]:null;}
function recordEvent(mac,action,index){
 const h=historyFor(mac);
 const events=[...h.events,{action,date:Date.now()}].slice(-20);
 model.history[mac]={index:index??h.index??null,events};
}
async function prune(){
 if(model.demo||model.filter?.mode!=='black')return;
 const rows=Object.fromEntries(model.filter.rows.map(r=>[r.mac,r.index]));
 let dirty=false;
 for(const [mac] of Object.entries(model.history)){
  const h=historyFor(mac);
  if(h.index!==null&&rows[mac]!==h.index){model.history[mac]={index:null,events:h.events};dirty=true;}
 }
 if(dirty)await saveHistory();
}
async function saveHistory(){return model.demo?{ok:true}:invoke('historyWrite',{history:model.history}).catch(()=>null);}
async function demoStart(){
 const wire=new P.DemoWire();
 model.demo=true;model.demoWire=wire;model.diagnostics=[];model.history={};model.saved=false;
 model.router=new P.Router(wire,P.DEMO_IDENTITY);
 model.checked=true;model.certificate='وضع تجريبي · الراوتر الوهمي جوّا التطبيق';
 model.phoneIps=['192.168.1.2'];model.self={model:'Demo Android',uiMode:1,widthDp:400,telephony:true};
 model.device={model:'HG6145F3',firmware:'RP3502'};model.atHome=true;
 model.line={link:'up',ip:'203.0.113.45',uptime:86400};
 {const now=new Date(),back=n=>{const d=new Date(now);d.setDate(d.getDate()-n);return dayKey(d);};
  model.usageDays={[back(6)]:{line:{sent:'47120000000',received:'171000000000'},wifi24:{sent:'15100000000',received:'1710000000'},wifi5:{sent:'32100000000',received:'5810000000'}},
   [back(1)]:{line:{sent:'52131445230',received:'1818286442'},wifi24:{sent:'17484026316',received:'1818286442'},wifi5:{sent:'35652605199',received:'5731972729'}}};}
 await model.router.login(P.DEMO_PASSWORD);
 model.lastPulse=Date.now();model.lastUsage=0;
 model.clients=await model.router.clients();
 model.filter=await model.router.filter();
 await loadOui();
 return 'وضع تجريبي: دخلت على راوتر وهمي. مفيش أي اتصال بشبكتك.';
}
function demoStop(){
 model.demo=false;model.demoWire=null;model.router=null;model.checked=false;model.certificate='';
 model.diagnostics=[];model.self=null;model.phoneIps=[];model.history={};model.saved=false;
 model.clients=[];model.filter=null;model.usage=null;
}
function report(){
 const mask=value=>String(value||'').replace(/([0-9A-Fa-f]{2}:[0-9A-Fa-f]{2}:[0-9A-Fa-f]{2}):[0-9A-Fa-f]{2}:[0-9A-Fa-f]{2}:[0-9A-Fa-f]{2}/g,'$1:xx:xx:xx');
 const scrub=text=>mask(text).replace(/[0-9A-Fa-f]{24,}/g,'…').replace(/("?(?:sessionid|session_id|token|cookie|pass(?:word|wd)?)"?\s*[:=]\s*"?)[^",\s}]+/gi,'$1…');
 const lines=[`النسخة: ${location.pathname.split('/')[2]||'?'} · الاتصال مع التطبيق: ${model.build?.bridge??'?'} · المدمجة في التطبيق: ${model.build?.seed??'?'}${model.build?.pending?` · مستنية التشغيل: ${model.build.pending}`:''}${model.build?.update?` · آخر تحقق: ${model.build.update.ok?'نجح':'فشل'} (${model.build.update.message})`:''}`,
  'تقرير تشخيص · تطبيق راوتر البيت',`الوقت: ${new Date().toISOString()}`,`وضع تجريبي: ${model.demo?'أيوه':'لأ'}`,
  `الموديل: ${model.device?.model||'مش معروف'} · الفيرموير: ${model.device?.firmware||'مش معروف'}`,
  `عدد الأجهزة: ${model.clients.length} · قواعد الفلتر: ${model.filter?.rows.length??'مش معروفة'}`,
  `حالة الفلتر: ${model.filter?.mode||'مش معروفة'} · مفعّل: ${model.filter?.enabled?'أيوه':'لأ'}`,
  `قراءات الاستخدام المحفوظة: ${Object.keys(model.usageDays).length} يوم`,'','الخطوات:'];
 for(const d of model.trace||[])lines.push(`- ${d.step}: ${d.result}`);
 lines.push('','ملاحظة: أرقام الـ MAC مقصوصة، ومفيش باسورد ولا رقم جلسة في التقرير.');
 return scrub(lines.join('\n')).slice(0,190000);
}
function buildFrom(s){
 const out={page:Number(s.pageVersion)||0,bridge:Number(s.bridge)||0,seed:Number(s.seed)||0,pending:Number(s.pending)||0,update:null};
 const u=s.update;
 if(u&&typeof u==='object')out.update={ok:!!u.ok,message:String(u.message||''),version:Number(u.version)||0,applied:!!u.applied,at:Number(u.at)||0};
 return out;
}
function dayKey(d){const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
async function homeState(){
 if(model.demo){model.atHome=true;return;}
 const out=await invoke('local').catch(()=>null);
 if(!out){model.atHome=null;return;}
 model.atHome=!!out.wifi&&(out.ips||[]).some(ip=>/^192\.168\.1\./.test(String(ip)));
}
async function loadDays(){
 if(model.demo)return;
 const out=await invoke('usageRead').catch(()=>null);
 if(out?.days)model.usageDays=out.days;
}
async function snapshot(){
 if(model.demo)return;
 const u=model.usage;if(!u)return;
 const entry={};
 for(const part of ['line','wifi24','wifi5']){
  const v=u[part];
  if(v&&/^[0-9]{1,20}$/.test(String(v.sent))&&/^[0-9]{1,20}$/.test(String(v.received)))entry[part]={sent:String(v.sent),received:String(v.received)};
 }
 if(!Object.keys(entry).length)return;
 const day=dayKey(new Date());
 model.usageDays={...Object.fromEntries(Object.entries({...model.usageDays,[day]:entry}).sort().slice(-400))};
 await invoke('usageWrite',{days:{[day]:entry}}).catch(()=>null);
}
async function check(){
 if(model.demo){
  const r=model.router;
  if(!r.valid)await r.login(P.DEMO_PASSWORD);
  await r.probe();await r.heartbeat();
  model.clients=await r.clients();model.filter=await r.filter();model.usage=await r.usage();
  return 'وضع تجريبي: الخطوات دي من الراوتر الوهمي، مش من شبكتك.';
 }
 const existing=model.router;
 if(existing?.valid){
  existing.mark('اختبار الاتصال','بدأ اختبار قراءة جديد.');await existing.probe();await existing.heartbeat();
  const optional=async f=>{try{await f();}catch(e){if(e?.auth)throw e;}};
  await optional(async()=>{model.clients=await existing.clients();});
  await optional(async()=>{model.filter=await existing.filter();await prune();});
  await optional(()=>existing.acl());await optional(async()=>{model.usage=await existing.usage();});
  return 'اختبار الاتصال خلص. شوف نتيجة كل خطوة تحت.';
 }
 clearSession();model.router=null;model.checked=false;model.certificate='';model.diagnostics=[];model.self=null;model.phoneIps=[];
 let conn;
 try{conn=await invoke('open',{},180000);}
 catch(e){model.diagnostics=[{step:'اتصال HTTPS',result:e.message}];throw e;}
 model.router=new P.Router(wire,conn.identity);await model.router.probe();
 model.checked=true;model.certificate=conn.subject||'';model.phoneIps=Array.isArray(conn.ips)?conn.ips:[];model.self=conn.self||null;
 model.device={model:String(conn.identity?.model||''),firmware:String(conn.identity?.firmware||'')};
 model.atHome=model.phoneIps.some(ip=>/^192\.168\.1\./.test(String(ip)));
 const first=await invoke('status').catch(()=>null);
 model.saved=!!first?.saved;model.canForget=!!first?.canForget;
 model.build=first?buildFrom(first):model.build;
 return 'الراوتر رد. تقدر تسجّل دخول بباسورد صفحة الراوتر.';
}
async function signIn(){
 if(!model.checked||!model.router)throw new P.AppError('اختبر اتصال الراوتر الأول.');
 if(model.demo){
  await model.router.login(P.DEMO_PASSWORD);
  model.lastPulse=Date.now();model.lastUsage=0;
  model.clients=await model.router.clients();model.filter=await model.router.filter();await loadOui();
  return 'وضع تجريبي: الدخول تم على الراوتر الوهمي.';
 }
 await model.router.login();
 model.lastPulse=Date.now();model.lastUsage=0;
 model.clients=await model.router.clients();
 model.filter=await model.router.filter();await prune();
 model.line=await model.router.wan().catch(()=>null);
 await loadOui();
 const wasSaved=model.saved;
 const now=await invoke('status').catch(()=>null);
 model.saved=!!now?.saved;model.canForget=!!now?.canForget;
 if(now)model.build=buildFrom(now);
 if(model.saved&&!wasSaved)return 'اتصلت براوتر البيت. الباسورد اتحفظ مشفّر على الموبايل، ومش هتحتاج تكتبه تاني.';
 return 'اتصلت براوتر البيت.';
}
async function inventory(){const r=current();model.clients=await r.clients();model.filter=null;model.filter=await r.filter();await prune();}
async function readUsage(){model.lastUsage=Date.now();model.usage=await current().usage();await snapshot();}
async function reauth(){
 if(model.demo){await model.router.login(P.DEMO_PASSWORD);return true;}
 const status=await invoke('status').catch(()=>null);
 if(!status?.saved)return false;
 await invoke('reauth');
 model.router.session='native';model.router.last=Date.now();model.router.verified=true;
 model.saved=true;
 return true;
}
function workingAgain(){send('notice',{message:'بنجدد جلسة الراوتر وبنراجع حالة الحظر…'});}
async function block(mac){
 const r=model.router;if(!r)throw new P.AppError('اختبر اتصال الراوتر الأول.',true);
 let result;
 try{result=await P.recoverWrite(r,intent=>r.block(mac,intent),fresh=>P.activeBlocks(fresh).filter(row=>row.mac===mac).length===1,reauth,workingAgain);model.filter=result.state;}
 catch(e){if(!e.cancel)model.filter=null;throw e;}
 model.lastPulse=Date.now();
 if(result.already)return 'قراءة الراوتر بتأكد إن الجهاز محظور بالفعل. مفيش طلب تاني اتبعت.';
 if(result.state?.wrote===false)return 'الجهاز كان محظور بالفعل. مفيش طلب جديد اتبعت.';
 const row=P.activeBlocks(model.filter).find(r=>r.mac===mac);recordEvent(mac,'block',row.index);
 const saved=await saveHistory();
 return saved?.ok?'الراوتر أكّد إضافة الجهاز للحظر.':'الراوتر أكّد الحظر، بس تاريخ الحظر متحفظش.';
}
async function unblock(mac){
 const r=model.router,rows=P.activeBlocks(model.filter).filter(r=>r.mac===mac);if(!r||rows.length!==1)throw new P.AppError('الجهاز مش ظاهر في قراءة الفلتر. حدّث القائمة.');
 const previous=rows[0];
 const h=historyFor(mac);
 if(h.index===null||h.index!==previous.index)throw new P.AppError('القاعدة دي مش من التطبيق، فمش هلمسها. لو محتاج تشيلها امسحها من صفحة الراوتر.',false);
 let result;
 try{result=await P.recoverWrite(r,intent=>r.unblock(previous,intent),fresh=>fresh.enabled&&fresh.mode==='black'&&fresh.rows.every(row=>row.mac!==mac&&row.index!==previous.index),reauth,workingAgain);model.filter=result.state;}
 catch(e){if(!e.cancel)model.filter=null;throw e;}
 model.lastPulse=Date.now();
 recordEvent(mac,'unblock',null);await saveHistory();
 if(result.already)return 'قراءة الراوتر بتأكد إن الحظر اتشال بالفعل. مفيش طلب تاني اتبعت.';
 return result.state?.wrote===false?'الحظر كان مشال بالفعل. مفيش طلب جديد اتبعت.':'الراوتر أكّد فك الحظر.';
}
const refreshUsage=()=>{
 if(Date.now()-model.lastUsage>=SAMPLE_MS)go(readUsage);
 else send('notice',{message:'استنى ٣٠ ثانية بين كل قراءة والتانية.'});
};
function touch(){try{N.inUse();}catch(_){}}
let started=false;
g.AppRouter={
 ready(){
  if(started)return;started=true;
  const version=Number(location.pathname.split('/')[2]);N.ready(version);
  show();void loadOui();try{N.update(version);}catch(_){}
  void invoke('bridge',{}).then(v=>{model.bridge=v||null;show();}).catch(()=>{});
  void homeState().then(show);void loadDays().then(()=>{if(model.selected==='usage')show();});
 },
 check(){touch();go(check);},signIn(){touch();go(signIn);},
 select(tab){model.selected=tab;touch();if(tab==='usage'&&model.router?.valid&&Date.now()-model.lastUsage>=SAMPLE_MS)go(readUsage);},
 refresh(tab){touch();if(tab==='usage')refreshUsage();else if(['devices','blocked'].includes(tab))go(inventory);},
 enable(){touch();go(async()=>{const r=current();try{model.filter=await r.enable();}catch(e){if(!e.cancel)model.filter=null;throw e;}return 'Blacklist الفاضية اشتغلت. اختار الجهاز اللي عايز تحظره.';});},
 block(mac){touch();go(()=>block(mac));},unblock(mac){touch();go(()=>unblock(mac));},
 bridge(on){touch();go(async()=>{
  const out=await invoke('bridge',{enabled:!!on});
  if(!out?.configured)throw new P.AppError('الجسر مش متظبط في النسخة دي، فمفيش حاجة اتشغلت.');
  model.bridge=out;
  return on?'الجسر اشتغل. هيفضل شغال على واي فاي البيت، وهيفضل يرجّع أوامر الراوتر اللي بتوصله.':'الجسر اتوقف. مفيش أي حاجة بتتنفّذ دلوقتي.';
 });},
 checkUpdate(){touch();go(async()=>{
  if(model.demo)throw new P.AppError('الوضع التجريبي مش بيتحقق من التحديثات.');
  const out=await invoke('update');
  if(!out?.ok)throw new P.AppError('مقدرتش أبدأ التحقق من التحديث.');
  await new Promise(r=>setTimeout(r,2500));
  const st=await invoke('status').catch(()=>null);
  if(st)model.build=buildFrom(st);
  const u=model.build?.update;
  if(!u)return 'التحقق بدأ. استنى ثانية وشوف النتيجة تحت.';
  if(!u.ok)throw new P.AppError(u.message);
  return u.message;
 });},
 shareReport(){touch();go(async()=>{
  const out=await invoke('share',{subject:'تقرير تشخيص · تطبيق راوتر البيت',text:report()});
  if(!out?.ok)throw new P.AppError('مقدرتش أفتح شاشة المشاركة.');
  return 'جهّزت التقرير وفتحت شاشة المشاركة. مفيش حاجة اتبعتت من التطبيق لوحده.';
 });},
 forget(){touch();go(async()=>{
  if(model.demo)throw new P.AppError('الوضع التجريبي مفيهوش باسورد محفوظ.');
  const out=await invoke('forget');
  if(!out?.ok)throw new P.AppError('مسح الباسورد المحفوظ متمش.');
  model.saved=false;model.canForget=false;
  return 'الباسورد المحفوظ اتمسح من الموبايل. هيتسأل عليه تاني في أول دخول، وهيتحفظ من جديد.';
 });},
 demo(on){touch();if(on){go(demoStart);return;}demoStop();show('');},
 demoCert(mode){touch();go(async()=>{await invoke('demoCertificate',{mode:mode==='change'?'change':'enrol'},180000);return mode==='change'?'دي شاشة «الشهادة اتغيرت» مع تأكيدها التاني. مفيش أي شهادة اتسجلت ولا اتغيرت في الوضع التجريبي.':'دي شاشة تسجيل الشهادة. مفيش أي شهادة اتسجلت في الوضع التجريبي.';});},
 hint(text){touch();if(typeof text==='string'&&text.length>0&&text.length<240)send('notice',{message:text});},
 fault(name){touch();if(!model.demo||!model.demoWire)return;model.demoWire.arm(name);show('اتسلّح خطأ واحد: هيتنفّذ في أول قراءة أو كتابة للفلتر وبعدها بيتشال لوحده.');}
};
g.routerForeground=function(active){model.foreground=active;if(active)tick();};
function tick(){
 if(!model.foreground||model.busy||!model.router?.verified)return;
 if(!model.router.valid){go(()=>{current();},false);return;}
 const now=Date.now();
 if(now-model.lastPulse>=75000){model.lastPulse=now;go(()=>current().heartbeat(),false);}
 else if(model.selected==='usage'&&now-model.lastUsage>=SAMPLE_MS)go(readUsage,false);
}
setInterval(tick,1000);
})(globalThis);
