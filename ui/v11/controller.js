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
const model={demo:false,demoWire:null,checked:false,router:null,certificate:'',diagnostics:[],clients:[],filter:null,usage:null,phoneIps:[],self:null,history:{},oui:new Map(),saved:false,canForget:false,selected:'devices',busy:false,foreground:true,lastPulse:0,lastUsage:0};
const SAMPLE_MS=30000;
let ouiLoad;
function loadOui(){if(!ouiLoad)ouiLoad=fetch('oui-map.tsv.gz',{cache:'no-store'}).then(r=>r.ok?r.text():Promise.reject()).then(s=>{model.oui=P.parseOui(s);}).catch(()=>{});return ouiLoad;}
function send(event,data={}){g.routerEvent?.(JSON.stringify({event,data}));}
function show(message='',error=false){
 const router=model.router,filter=model.filter;
 const known=Object.fromEntries(model.clients.map(c=>[c.mac,c.name]));
 const candidates=model.clients.filter(c=>c.active!==false&&model.phoneIps.includes(c.ip));
 const clients=model.clients.map(c=>{
  const phone=candidates.length===1&&candidates[0]===c;
  const own=phone?ownProfile(model.self):null;
  return {...c,...P.macRegistry(c.mac,model.oui),...own,phone};
 });
 const blocked=P.activeBlocks(filter).map(r=>({mac:r.mac,name:known[r.mac]||'',date:model.history[r.mac]?.index===r.index?model.history[r.mac].date:null}));
 send('state',{message,error,checked:model.checked,signedIn:!!router?.valid,saved:model.saved,canForget:model.canForget,certificate:model.certificate,clients,blocked,
  trace:router?.trace||model.diagnostics,mode:filter?.mode||'',filterEnabled:!!filter?.enabled,canEnable:P.canEnable(filter),
  canBlock:!!filter?.enabled&&filter?.mode==='black',knownRules:filter?.rows.map(r=>r.mac)||[],
  usage:{...model.usage,available:!!model.usage,rateKnown:false,estimates:[],text:sizedUsage(model.usage)},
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
async function prune(){
 if(model.demo||model.filter?.mode!=='black')return;
 const rows=Object.fromEntries(model.filter.rows.map(r=>[r.mac,r.index]));
 let dirty=false;
 for(const [mac,value] of Object.entries(model.history))if(rows[mac]!==value?.index){delete model.history[mac];dirty=true;}
 if(dirty)await saveHistory();
}
async function saveHistory(){return model.demo?{ok:true}:invoke('historyWrite',{history:model.history}).catch(()=>null);}
async function demoStart(){
 const wire=new P.DemoWire();
 model.demo=true;model.demoWire=wire;model.diagnostics=[];model.history={};model.saved=false;
 model.router=new P.Router(wire,P.DEMO_IDENTITY);
 model.checked=true;model.certificate='وضع تجريبي · الراوتر الوهمي جوّا التطبيق';
 model.phoneIps=['192.168.1.2'];model.self={model:'Demo Android',uiMode:1,widthDp:400,telephony:true};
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
 const first=await invoke('status').catch(()=>null);
 model.saved=!!first?.saved;model.canForget=!!first?.canForget;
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
 await loadOui();
 const wasSaved=model.saved;
 const now=await invoke('status').catch(()=>null);
 model.saved=!!now?.saved;model.canForget=!!now?.canForget;
 if(model.saved&&!wasSaved)return 'اتصلت براوتر البيت. الباسورد اتحفظ مشفّر على الموبايل، ومش هتحتاج تكتبه تاني.';
 return 'اتصلت براوتر البيت.';
}
async function inventory(){const r=current();model.clients=await r.clients();model.filter=null;model.filter=await r.filter();await prune();}
async function readUsage(){model.lastUsage=Date.now();model.usage=await current().usage();}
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
 const row=P.activeBlocks(model.filter).find(r=>r.mac===mac);model.history[mac]={index:row.index,date:Date.now()};
 const saved=await saveHistory();
 return saved?.ok?'الراوتر أكّد إضافة الجهاز للحظر.':'الراوتر أكّد الحظر، بس تاريخ الحظر متحفظش.';
}
async function unblock(mac){
 const r=model.router,rows=P.activeBlocks(model.filter).filter(r=>r.mac===mac);if(!r||rows.length!==1)throw new P.AppError('الجهاز مش ظاهر في قراءة الفلتر. حدّث القائمة.');
 const previous=rows[0];let result;
 try{result=await P.recoverWrite(r,intent=>r.unblock(previous,intent),fresh=>fresh.enabled&&fresh.mode==='black'&&fresh.rows.every(row=>row.mac!==mac&&row.index!==previous.index),reauth,workingAgain);model.filter=result.state;}
 catch(e){if(!e.cancel)model.filter=null;throw e;}
 model.lastPulse=Date.now();
 delete model.history[mac];await saveHistory();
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
 },
 check(){touch();go(check);},signIn(){touch();go(signIn);},
 select(tab){model.selected=tab;touch();if(tab==='usage'&&model.router?.valid&&Date.now()-model.lastUsage>=SAMPLE_MS)go(readUsage);},
 refresh(tab){touch();if(tab==='usage')refreshUsage();else if(['devices','blocked'].includes(tab))go(inventory);},
 enable(){touch();go(async()=>{const r=current();try{model.filter=await r.enable();}catch(e){if(!e.cancel)model.filter=null;throw e;}return 'Blacklist الفاضية اشتغلت. اختار الجهاز اللي عايز تحظره.';});},
 block(mac){touch();go(()=>block(mac));},unblock(mac){touch();go(()=>unblock(mac));},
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
