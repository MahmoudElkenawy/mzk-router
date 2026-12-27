(() => {
'use strict';
const $ = id => document.getElementById(id);
const surface = $('surface'), notice = $('alert'), tabs = $('tabs');
const nav = [['devices','الأجهزة','devices'],['blocked','الحظر','blocked'],['usage','الاستخدام','usage'],['diagnostics','اختبر الاتصال','diagnostics']];
const icons = {
 devices:'M4 5h14a1 1 0 0 1 1 1v9H3V6a1 1 0 0 1 1-1ZM2 18h18',
 blocked:'M11 2 3 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6l-8-4Z M8 11h6',
 usage:'M3 19h17M6 15v-4m5 4V8m5 7V4',
 diagnostics:'M2 12h4l3-7 4 12 3-5h4',
 wifi:'M2 8a14 14 0 0 1 18 0M5 11a9 9 0 0 1 12 0m-9 3a4 4 0 0 1 6 0m-3 4h.01',
 cable:'M3 6h6v10H3zM5 3v3m2-3v3m-1 10v2c0 2 2 3 4 3h4c2 0 4-2 4-4V9m-2 0h4V4h-4z',
 phone:'M8 2h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm2 15h2',
 tablet:'M6 3h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 13h2',
 tv:'m8 2 3 3 3-3M3 5h16v12H3zM6 17v3m10-3v3',
 laptop:'M5 4h12l1 10H4Zm-1 10-2 4h18l-2-4',
 computer:'M3 4h16v11H3zM11 15v3m-4 1h8',
 android:'M5 11a6 6 0 0 1 12 0zM7 6 5 3m10 3 2-3m-9 13v2m6-2v2m-7-5h8v3H7z',
 printer:'M7 3h8v5H7zM4 8h14v7h-3m-8 0H4zm3 4h8v7H7z',
 console:'M7 7h8c2 0 3 2 4 5 1 3-1 5-3 3l-2-2H8l-2 2c-2 2-4 0-3-3 1-3 2-5 4-5Zm1 2v4m-2-2h4m5 0h.01m2 1h.01',
 other:'M4 5h14a1 1 0 0 1 1 1v9H3V6a1 1 0 0 1 1-1ZM2 18h18'
};
let state = {}, tab = 'devices', busy = false, status = '', failed = false, previousKey = '', loginRememberInitialized = false;
const numbers = new Intl.NumberFormat('ar-EG');
const dateFmt = new Intl.DateTimeFormat('ar-EG',{ dateStyle:'medium', timeStyle:'short' });
function node(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
function add(parent,...kids) { parent.append(...kids); return parent; }
function icon(which) {
 const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 22 22'); svg.setAttribute('aria-hidden','true');
 const p=document.createElementNS(ns,'path'); p.setAttribute('d',icons[which] || icons.devices); svg.append(p); return svg;
}
function call(name,...args) { const api=window.AppRouter||window.HomeRouter; if (api && typeof api[name] === 'function') api[name](...args); }
function btn(text, cls, work) { const b=node('button',cls,text); b.type='button'; b.disabled=busy; b.addEventListener('click',work); return b; }
function disable(b) { b.dataset.unavailable='true'; b.disabled=true; return b; }
function sa(text) { return node('p','body-text',text); }
function small(text) { return node('p','footnote',text); }
function panel(title,cls='') { return add(node('section','card '+cls),node('h2','',title)); }
function tip(title,body,cls='') { return add(panel(title,cls),sa(body)); }
function refresh() { call('refresh',tab); }
function title(t,sub,action) { const h=add(node('div','heading'),add(node('div'),node('h1','',t),sa(sub))); if(action) h.append(action); return h; }
function dt(grid,key,value,ltr=false) { const dd=node('dd',ltr?'num':'',value==null||value===''?'مش معروف':value); return add(grid,add(node('div'),node('dt','',key),dd)); }
function overview() {
 const section=add(node('section','intro'),node('p','eyebrow','تطبيق محلي للراوتر'),node('h1','','تابع شبكة البيت من موبايلك'),sa('الأجهزة، الحظر، واستخدام الخط في مكان واحد. مفيش سيرفر أو حساب خارجي.'));
 const c=panel('قبل تسجيل الدخول');
 add(c,sa('وصل الموبايل بواي فاي البيت واضغط اختبار الاتصال. التطبيق مش هيبعت تسجيل دخول لو الراوتر ما ردّش.'),btn('اختبر الاتصال','primary wide',()=>call('check')));
 const demo=panel('راوتر وهمي للتجربة');
 add(demo,sa('راوتر وهمي جوّا التطبيق، بيجاوب نفس أوامر الفيرموير عشان تجرّب الحظر وفك الحظر والأخطاء من غير ما تلمس شبكتك.'),btn('افتح الوضع التجريبي','secondary wide',()=>call('demo',true)));
 add(surface,section,c,demo,small('FiberHome HG6145F3 · RP3502'));
 if (state.trace?.length) diagnosticsRows();
}
function input(label, value, pass=false) {
 const n=node('input'); n.dir=pass?'auto':'ltr'; n.type=pass?'password':'text'; n.readOnly=!pass;
 n.value=value; n.maxLength=256; n.autocomplete='off'; n.spellcheck=false;
 if(pass) { n.placeholder=state.demo?'الباسورد الوهمي: demo':state.saved?'سيبه فاضي لو هتستخدم الباسورد المحفوظ':'اكتب الباسورد بتاع صفحة الراوتر'; n.setAttribute('autocapitalize','none'); }
 return [add(node('label','field'),node('span','',label),n),n];
}
function clearButton() {
 const b=node('button','text-button wide','امسح الباسورد المحفوظ'); b.type='button';
 let armed=false, timer=0;
 const reset=()=>{armed=false;b.textContent='امسح الباسورد المحفوظ';};
 b.addEventListener('click',()=>{
  if(!armed){armed=true;b.textContent='متأكد؟ اضغط تاني للمسح';timer=setTimeout(reset,6000);return;}
  clearTimeout(timer);reset();call('forget');
 });
 return b;
}
function login() {
 const demo=!!state.demo;
 const section=add(node('section','intro'),node('p','eyebrow',demo?'الراوتر الوهمي ردّ':'راوتر البيت ردّ'),
  node('h1','',demo?'دخول على الراوتر الوهمي':'سجّل دخول الراوتر'),
  sa(demo?'الباسورد الوهمي demo، وبيتدخل من غير ما تكتبه.':'باسورد صفحة الراوتر بيتكتب في شاشة التطبيق نفسه، مش في الصفحة، ومش بيوصل لأي كود بيتحدّث من النت.'));
 const form=node('form','card');
 const [addr]=input('عنوان الراوتر',demo?'192.0.2.10':'192.168.1.1');
 const [admin]=input('اسم المستخدم',demo?'demo':'admin');
 add(form,add(node('div','form-grid'),addr,admin),
  sa(demo?'':state.saved?'في باسورد محفوظ مشفّر على الموبايل، وبيتستخدم تلقائي. مش محتاج تكتبه كل مرة.':'أول مرة تدخل، الباسورد بيتحفظ مشفّر على الموبايل وبيتستخدم بعد كده تلقائي.'));
 const submit=node('button','primary wide','دخول'); submit.type='submit'; submit.disabled=busy;
 form.addEventListener('submit',e=>{e.preventDefault(); if(!busy)call('signIn');});
 add(form,submit);
 if(!demo&&state.saved&&state.canForget) add(form,clearButton());
 add(surface,section,form,btn('اختبر الاتصال','text-button wide',()=>call('check')));
 if (state.certificate) add(surface,add(panel('شهادة اتصال الراوتر'),node('code','certificate num',state.certificate),small('الشهادة محلية؛ التطبيق بياخد نفس الشهادة طول الاتصال وبيوقف لو اتغيّرت.')));
 if (state.trace?.length) diagnosticsRows();
}
function rowIcon(which){return add(node('span','row-icon'),icon(which));}
function headerFor(device, cls, marker) {
 const named=add(node('div','entry-title'),node('h2','',device.name||'جهاز من غير اسم'),node('p','status '+cls,marker));
 named.firstChild.dir='auto';
 return add(node('div','topline'), rowIcon(device.deviceIcon || (device.type ? (device.type.startsWith('Wi-Fi')?'wifi':'cable') : 'blocked')), named);
}
function since(s) {
 if (s==null||s<0) return null;
 if (s<60) return `${numbers.format(s)} ثانية`;
 const hours=Math.floor(s/3600), minutes=Math.floor(s/60)%60;
 return hours?`${numbers.format(hours)} س ${numbers.format(minutes)} د`:`${numbers.format(minutes)} دقيقة`;
}
function lineCard() {
 const l=state.line;
 if(!l||(l.link==null&&l.ip==null&&l.uptime==null))return null;
 const c=panel('حالة الخط');
 const grid=node('dl','stats');
 dt(grid,'الرابط',l.link==null?'مش متاح':l.link==='up'?'شغّال':l.link==='down'?'مفصول':String(l.link));
 dt(grid,'عنوان WAN',l.ip==null?'مش متاح':String(l.ip),true);
 dt(grid,'مدة التشغيل',l.uptime==null?'مش متاح':since(l.uptime));
 if(l.error)dt(grid,'آخر خطأ اتصال',String(l.error),true);
 add(c,grid);
 if(l.nat)add(c,small('العنوان ده جاي من شبكة المشغّل (NAT)، مش عنوان عام.'));
 add(c,small(state.demo?'أرقام وهمية للعرض في الوضع التجريبي.':'من قراءة حالة الخط عند الراوتر؛ الخط المربوط (Bridge) مش بيتعرض كخط إنترنت تاني.'));
 return c;
}
function devices() {
 const list=state.clients||[];
 add(surface,title('الأجهزة',`${numbers.format(list.length)} جهاز في قائمة الراوتر`,btn('تحديث','secondary',refresh)));
 const line=lineCard(); if(line)add(surface,line);
 if (state.canEnable) add(surface,add(tip('الحظر غير مفعّل','شغّل Blacklist الفاضية الأول. ده مش هيحظر أي جهاز لوحده.','warn'),btn('تشغيل Blacklist','secondary wide',()=>call('enable'))));
 else if (state.mode && state.mode!=='black') add(surface,tip('وضع الحظر مختلف','التطبيق مش بيغيّر وضع الراوتر لـ Blacklist أو Whitelist لوحده.','warn'));
 else if (state.mode==='black'&&!state.canBlock) add(surface,tip('فيه قواعد محفوظة والفلتر مقفول','التطبيق مش هيشغّل فلتر فيه أجهزة محفوظة. راجع القواعد من صفحة الراوتر.','warn'));
 if (!list.length) add(surface,tip('مفيش أجهزة ظاهرة','اسحب لتحت أو اضغط تحديث عشان تقرأ القائمة من الراوتر.'));
 const seenRules=new Set(state.knownRules||[]);
 const activeRules=new Set((state.blocked||[]).map(d=>d.mac));
 for (const d of list) {
  const marker=d.phone?'ممكن يكون الموبايل ده':d.active===true?'متصل':d.active===false?'مش متصل':d.type;
  const top=headerFor(d,d.active===true?'good':'',marker);
  const profile=add(node('div','profile'),node('span','kind',d.deviceKind||'النوع مش معروف'));
  if(d.model) profile.append(add(node('span','model-label'),node('bdi','',d.model),node('small','',d.modelSource||'من الجهاز')));
  const source=d.reason?small(d.reason):node('span');
  const grid=node('dl','stats');
  dt(grid,'IP',d.ip,true); dt(grid,'MAC',d.mac,true); dt(grid,'الاتصال',d.type);
  dt(grid,'متصل من',d.active===false?null:since(d.uptime)); dt(grid,'الإشارة',d.signal==null?null:`${d.signal} dBm`,true);
  const vendor=d.vendor || (d.localAddress?'مش معروف · عنوان خاص أو عشوائي':'مش معروف');
  dt(grid,'الشركة المسجّلة للـ MAC',vendor,!!d.vendor);
  let hint, action;
  if(activeRules.has(d.mac)) {
   action=disable(btn('محظور','secondary',()=>{}));
   hint='تقدر تفك الحظر من تبويب الحظر.';
  } else if(seenRules.has(d.mac)) {
   action=disable(btn('احظر الجهاز','danger',()=>{}));
   hint='له قاعدة في الفلتر بالفعل. راجعها من صفحة الراوتر.';
  } else if(!state.canBlock) {
   const known=!!state.mode;
   action=btn('احظر الجهاز','danger',()=>call('hint',!known?'حالة الفلتر مش معروفة. اضغط «تحديث» فوق الأول عشان أقرأها من الراوتر.':state.canEnable?'Blacklist مقفولة. اضغط «تشغيل Blacklist» فوق الأول، وبعدها اقدر أحظر الجهاز.':'مش متاح في وضع الفلتر الحالي. الحظر بيشتغل في وضع Blacklist بس.'));
   hint=!known?'حالة الفلتر مش معروفة. اضغط «تحديث».':state.canEnable?'محتاج تشغّل Blacklist الفاضية فوق الأول.':'مش متاح في وضع الفلتر الحالي.';
  } else {
   action=btn('احظر الجهاز','danger',()=>call('block',d.mac));
   hint='بيضِيف الجهاز لفلتر الراوتر، مش فصل Wi-Fi فوري.';
  }
  const card=add(node('section','card'),top,profile,source,grid,add(node('div','row-action'),action,small(hint)));
  const t=timelineCard(state.history?.[d.mac],'تاريخ الحظر'); if(t)card.append(t);
  add(surface,card);
 }
 if(list.length) add(surface,small('الترتيب حسب النشاط الحالي: اللي بيتبادل بيانات دلوقتي فوق، وبعده المتصل، وفي الآخر اللي مش متصل.'));
 if(list.length) add(surface,small('اسم الجهاز للعرض بس، مش دليل على نوعه. الشركة من سجل IEEE للـ MAC وممكن تكون شركة كارت الشبكة.'));
}
function timelineCard(events,label) {
 if(!events||!events.length)return null;
 const c=panel(label||'تاريخ الحظر');
 const list=node('ol','timeline');
 for(const e of events) add(list,node('li','',`${e.action==='block'?'اتحظر':'اتفك'} · ${dateFmt.format(new Date(e.date))}`));
 add(c,list);
 return c;
}
function foreignRules() {
 const list=(state.rules||[]).filter(r=>!r.ours);
 if(!list.length)return null;
 const c=panel('قواعد موجودة على الراوتر مش من التطبيق','warn');
 add(c,sa('القواعد دي موجودة في فلتر الراوتر ومش التطبيق اللي ضافها، فالتطبيق مش بيعرض لها زرار حذف ومش هيلمسها.'),
  small('لو عايز تشيلها، امسحها من صفحة الراوتر نفسه.'));
 for(const r of list) {
  const grid=node('dl','stats'); dt(grid,'MAC',r.mac,true); dt(grid,'رقم القاعدة',String(r.index),true); dt(grid,'مفعّلة',r.enabled===false?'لأ':'أيوه');
  add(c,add(node('div','trace-row'),grid));
 }
 return c;
}
function blocked() {
 const list=state.blocked||[];
 add(surface,title('المحظورين','MAC Filter · Blacklist',btn('تحديث','secondary',refresh)));
 if (!state.mode) return void add(surface,tip('مش قادرين نأكد حالة الحظر','اضغط تحديث عشان تقرأ القواعد من الراوتر.'));
 if (!state.canBlock) add(surface,tip('Blacklist مش شغّالة','التطبيق بيعرض الأجهزة اللي اتحظرت بفلتر MAC في وضع Blacklist بس.'));
 else if (!list.filter(x=>x.ours).length&&!foreignRules()) add(surface,tip('مفيش أجهزة محظورة','لما تحظر جهاز من قائمة الأجهزة هيظهر هنا وتقدر تفك حظره.'));
 for(const d of list.filter(x=>x.ours)) {
  const top=headerFor(d,'','محظور'); top.append(btn('فك الحظر','secondary',()=>call('unblock',d.mac)));
  const grid=node('dl','stats'); dt(grid,'MAC',d.mac,true); dt(grid,'تاريخ الحظر',d.date==null?'مش معروف':dateFmt.format(new Date(d.date)));
  const card=add(node('section','card'),top,grid);
  const t=timelineCard(d.events,'تاريخ الجهاز ده'); if(t)card.append(t);
  add(surface,card);
 }
 const foreign=foreignRules(); if(foreign)add(surface,foreign);
}
function metric(label,value) {
 let text;
 try { text=numbers.format(BigInt(value)); } catch(_) { text='مش متاح'; }
 return add(node('div','metric'),node('span','metric-label',label),node('strong','num',text));
}
function reading(label,part,raw) {
 const shown=part?.value!==undefined?{value:part.value,unit:part.unit}:{value:grouped(raw??''),unit:'بايت'};
 return add(node('div','metric'),node('span','metric-label',label),node('strong','num',shown.value),node('span','metric-unit',shown.unit));
}
function grouped(value) { return String(value ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function totals(title, data, text, explain) {
 const c=panel(title);
 if(!data) return add(c,sa('القراءة مش متاحة دلوقتي.'));
 return add(c,add(node('div','metric-row'),reading('استقبال',text?.received,data.received),reading('إرسال',text?.sent,data.sent)),
  small(explain),
  small(`العداد الخام من الراوتر: استقبال ${grouped(data.received)} بايت · إرسال ${grouped(data.sent)} بايت.`));
}
function rangeRows(fromDay,toDay){
 const a=state.usageDays?.[fromDay],b=state.usageDays?.[toDay];
 if(!a||!b)return [sa('مفيش قراءة محفوظة في اليومين دول. اختار يومين فيهم قراءات.')];
 if(fromDay>=toDay)return [sa('اختار يوم بداية قبل يوم النهاية.')];
 const rows=[sa(`الفرق بين قراءة يوم ${fromDay} وقراءة يوم ${toDay}.`)];
 for(const [key,label] of [['line','خط الإنترنت'],['wifi24','Wi-Fi 2.4G'],['wifi5','Wi-Fi 5G']]){
  if(!a[key]||!b[key]){rows.push(small(`${label}: مش متاح في القراءتين.`));continue;}
  const down=BigInt(b[key].received)-BigInt(a[key].received),up=BigInt(b[key].sent)-BigInt(a[key].sent);
  if(down<0n||up<0n){rows.push(small(`${label}: العداد رجع لصفر بين القراءتين (الراوتر اتفصل أو اتظبط)، فمفيش فرق أقدر أحسبه.`));continue;}
  rows.push(add(node('div','metric-row'),reading('نزّل',null,String(down)),reading('رفع',null,String(up))));
 }
 rows.push(small('دي فروق عدادات الراوتر بين قراءتين محفوظتين، مش استهلاك الباقة عند WE.'));
 return rows;
}
function rangePanel() {
 const days=Object.keys(state.usageDays||{}).sort();
 const c=panel('استهلاك من يوم ليوم');
 if(days.length<2){
  add(c,sa('محتاج قراءتين في يومين مختلفين عشان أحسب الفرق بينهم.'),
   small(days.length?`أول يوم متاح: ${days[0]}. التطبيق بيحفظ قراية واحدة كل يوم أول ما تفتح الصفحة دي.`:'لسه مفيش قراءات محفوظة. افتح الصفحة دي كل يوم مرة عشان تتسجل قراية.'));
  return c;
 }
 add(c,sa('اختار الفترة، والفرق بيتحسب من قراءتين محفوظتين للراوتر.'),
  small(`أول يوم متاح: ${days[0]} · آخر يوم: ${days[days.length-1]}. الحفظ بدأ من أول يوم فتحت فيه الصفحة دي.`));
 const from=node('input','');from.type='date';from.min=days[0];from.max=days[days.length-1];from.value=days[0];
 const to=node('input','');to.type='date';to.min=days[0];to.max=days[days.length-1];to.value=days[days.length-1];
 const out=node('div','range-result');
 const update=()=>{out.replaceChildren(...rangeRows(from.value,to.value));};
 from.addEventListener('change',update);to.addEventListener('change',update);
 add(c,add(node('div','form-grid'),add(node('label','field'),node('span','','من يوم'),from),add(node('label','field'),node('span','','لحد يوم'),to)),out);
 update();
 return c;
}
function usage() {
 const data=state.usage||{};
 const text=data.text||{};
 add(surface,title('الاستخدام','عدادات من الراوتر · بالميجابايت، والكبير بالجيجابايت',btn('تحديث','secondary',refresh)),
     totals('خط الإنترنت',data.line,text.line,'إجمالي عدّاد الخط. مش استهلاك الباقة عند WE.'),
     totals('Wi-Fi 2.4G',data.wifi24,text.wifi24,'عداد تراكمي من الراوتر لشبكة 2.4.'),
     totals('Wi-Fi 5G',data.wifi5,text.wifi5,'عداد تراكمي من الراوتر لشبكة 5.'));
 const estimate=panel('لكل جهاز · تقديري');
 if (!data.rateKnown) add(estimate,sa('الراوتر مبيرجّعش عداد بايت لكل جهاز. اللي بيرجّعه UpSpeed و DownSpeed، ووحدتها مش مذكورة في أي صفحة من صفحات الفيرموير، فمش بنحوّلها لاستهلاك. الأرقام اللي فوق هي عدادات الراوتر لكل خط وشبكة.'));
 else if (!data.estimates?.length) add(estimate,sa('سيب الشاشة مفتوحة ٣٠ ثانية على الأقل عشان يجمع قراءتين.'));
 else {
  add(estimate,sa('حساب من سرعات متقطعة، طول ما الشاشة مفتوحة. مش عداد بايت فعلي.'));
  for(const d of data.estimates) add(estimate,add(node('div','trace-row'),node('h3','',d.name||d.mac),add(node('div','metric-row'),metric('تنزيل تقديري · بايت',Math.round(d.down)),metric('رفع تقديري · بايت',Math.round(d.up)))));
 }
 add(surface,estimate,rangePanel());
}
function diagnosticsRows() {
 const p=panel('نتيجة الخطوات');
 const data=state.trace||[];
 if(!data.length) add(p,sa('لسه مفيش خطوات اتعملت.'));
 for(const d of data) add(p,add(node('div','trace-row'),node('code','num',d.step),node('p','trace-result',d.result)));
 add(surface,p);
}
function versionCard() {
 const b=state.build; if(!b)return null;
 const c=panel('نسخة البرنامج');
 add(c,sa(`انت على النسخة ${numbers.format(b.page)}.`),
  small(`نسخة الصفحة الشغالة: ${numbers.format(b.page)} · نسخة الاتصال بين الصفحة والتطبيق: ${numbers.format(b.bridge)} · النسخة المدمجة جوّه التطبيق: ${numbers.format(b.seed)}${b.pending?` · نسخة جديدة مستنية التشغيل: ${numbers.format(b.pending)}`:''}`));
 if(b.update) add(c,b.update.ok?small(`آخر تحقق من التحديث: ${b.update.message}`):tip('آخر تحقق من التحديث فشل',b.update.message,'warn'));
 add(c,btn('تحقق من التحديث','secondary wide',()=>call('checkUpdate')),
  small('التحديث بينزل من السيرفر ويتأكد توقيعه، وبيشتغل لما تقفل التطبيق وتفتحه تاني.'));
 return c;
}
function bridgeCard() {
 const b=state.bridge;
 const c=panel('جسر التشخيص');
 add(c,sa('بيخلي التطبيق ينفّذ أوامر الراوتر اللي بتيجي من بره، وهو على واي فاي البيت بس. مفيش أي حاجة بتشتغل غير لما تشغّله من هنا، والبيانات مشفّرة من الطرف للطرف.'));
 if(b&&b.configured===false)add(c,small('الجسر مش متظبط في النسخة دي.'));
 else add(c,btn(b&&b.enabled?'وقّف الجسر':'شغّل الجسر','secondary wide',()=>call('bridge',!(b&&b.enabled))));
 if(b&&b.last)add(c,small(`آخر نتيجة: ${b.last} · عدد الأوامر اللي اتنفّذت: ${numbers.format(b.handled||0)}`));
 add(c,small('التحكم في الجهاز نفسه (Shizuku) مش في النسخة دي. ولما ييجي: بيقف بعد كل ريستارت لحد ما تشغّله من شاشة الواي فاي، ومش بيعدّي شاشة القفل.'));
 return c;
}
function passwordCard() {
 if(state.demo)return null;
 const c=panel('باسورد الراوتر');
 if(state.saved){
  add(c,sa('الباسورد محفوظ مشفّر على الموبايل، وبيتستخدم تلقائي عند الدخول.'),
   small('لو مسحته، هيتسأل عليه تاني في أول دخول، وهيتحفظ من جديد بعد ما تدخل.'));
  if(state.canForget)add(c,clearButton());
 } else add(c,sa('مفيش باسورد محفوظ على الموبايل.'),small('أول مرة تدخل، الباسورد بيتحفظ مشفّر على الموبايل وبيتستخدم بعد كده تلقائي.'));
 return c;
}
function diagnostics() {
 add(surface,title('اختبر الاتصال','الاختبار للقراءة بس.',btn('ابدأ الاختبار','secondary',()=>call('check'))));
 const ver=versionCard(); if(ver)add(surface,ver);
 const br=bridgeCard(); if(br)add(surface,br);
 const pw=passwordCard(); if(pw)add(surface,pw);
 add(surface,add(panel('تقرير التشخيص'),sa('تقرير نصي عن حالة التطبيق والخطوات الأخيرة، من غير باسورد ولا أرقام جلسة، وأرقام الـ MAC مقصوصة. التطبيق بيفتح شاشة المشاركة ومش بيبعت حاجة لوحده.'),btn('شارك تقرير التشخيص','secondary wide',()=>call('shareReport'))));
 if (state.certificate) add(surface,add(panel('شهادة اتصال الراوتر'),node('code','certificate num',state.certificate)));
 diagnosticsRows();
 if(state.build)add(surface,small(`نسخة الصفحة ${numbers.format(state.build.page)} · bridge ${numbers.format(state.build.bridge)} · seed ${numbers.format(state.build.seed)}${state.build.pending?` · نسخة مستنية ${numbers.format(state.build.pending)}`:''}`));
 add(surface,small('التطبيق بيعرض نتيجة كل خطوة من غير الباسورد أو رقم الجلسة.'),small('تحديث الشاشة واتصال الراوتر بينزل كملفات؛ أي تغيير مطلوب في أندرويد نفسه محتاج تثبيت من النظام.'));
}
const faultButtons=[['loginPage','صفحة دخول بدل البيانات'],['unauthorized','رفض 401'],['malformed','رد مشوّه'],['drop','مفيش رد'],['delay','تأخير ٤ ثواني']];
function demoBanner() {
 const c=panel('وضع تجريبي','warn');
 add(c,sa('ده راوتر وهمي جوّا التطبيق. اللي بتشوفه مش شبكتك، ومفيش أي طلب بيخرج من الموبايل.'),
  small('الفلتر بيبدأ مقفول زي أول مرة عندك: شغّل Blacklist الفاضية الأول، وبعدها احظر أي جهاز. الأخطاء اللي تحت بتتنفّذ مرة واحدة على أول قراءة أو كتابة للفلتر، وبعدها بتتشال لوحدها.'),
  small('لو الجلسة الوهمية قطعت، اضغط دخول وخانة الباسورد فاضية: الباسورد الوهمي demo ومش بيتحفظ ولا بيلمس الباسورد بتاعك.'));
 const armed=faultButtons.filter(([key])=>state.demoFaults?.[key]).map(([,label])=>label);
 add(c,small(armed.length?`مسلّح دلوقتي: ${armed.join(' · ')}`:'مفيش خطأ مسلّح. اضغط واحد قبل ما تحظر جهاز.'));
 const row=node('div','demo-actions');
 for(const [key,label] of faultButtons) row.append(btn(label,'text-button',()=>call('fault',key)));
 const certs=node('div','demo-actions');
 certs.append(btn('شاشة تسجيل الشهادة','text-button',()=>call('demoCert','enrol')),
  btn('شاشة شهادة اتغيرت','text-button',()=>call('demoCert','change')));
 add(c,certs);
 add(c,row,btn('اخرج من الوضع التجريبي','secondary wide',()=>call('demo',false)));
 return c;
}
function homeBanner() {
 if(state.atHome!==false)return null;
 return tip('انت مش على واي فاي البيت','موبايلك مش متوصل بشبكة البيت على 192.168.1.x، فالتطبيق مش هيقدر يوصل للراوتر دلوقتي. وصّل واي فاي البيت الأول وبعدها اضغط «اختبر الاتصال».','warn');
}
function render(rebuild=true) {
 const chip=$('link-state'); chip.classList.toggle('online',!!state.signedIn);
 chip.lastElementChild.textContent=state.demo?'وهمي':state.signedIn?'متصل':state.checked?'الراوتر ردّ':'مش متصل';
 const brand=$('brand-name'),modelLine=$('brand-model');
 if(brand) brand.textContent=state.demo?'راوتر وهمي':'راوتر البيت';
 if(modelLine) modelLine.textContent=state.demo?'Demo · مفيش اتصال حقيقي':'WE FiberHome · HG6145F3';
 document.title=state.demo?'راوتر وهمي · تجربة':'راوتر البيت';
 notice.textContent=status; notice.hidden=!status; notice.className=failed?'error':'alert';
 const key=state.signedIn?tab:state.checked?'login':'home';
 if(rebuild||previousKey!==key) {
  previousKey=key; surface.replaceChildren();
  if(!state.signedIn) state.checked?login():overview();
  else ({devices,blocked,usage,diagnostics})[tab]();
  if(state.demo) surface.prepend(demoBanner());
  const home=homeBanner(); if(home) surface.prepend(home);
 }
 tabs.hidden=!state.signedIn;
 tabs.replaceChildren(...nav.map(([id,label,which])=>{
  const b=btn('','tab',()=>{if(tab!==id){tab=id;status='';failed=false;window.scrollTo(0,0);render();call('select',tab);}});
  b.disabled=false; if(tab===id)b.setAttribute('aria-current','page'); return add(b,icon(which),node('span','',label));
 }));
 if (!rebuild) for(const b of surface.querySelectorAll('button')) b.disabled=busy||b.dataset.unavailable==='true';
}
window.routerEvent = raw => {
 const value=JSON.parse(raw);
 if(value.event==='busy'){busy=true;status='جاري الاتصال بالراوتر…';failed=false;render(false);return;}
 if(value.event==='notice'){status=value.data.message||'';failed=false;render(false);return;}
 if(value.event==='state') {
  const wasIn=!!state.signedIn;
  busy=false;state=value.data||{};
  if(!wasIn&&state.signedIn){tab='devices';call('select',tab);}
  status=state.message||'';failed=!!state.error;render();
 }
};
let pull=null;
window.addEventListener('touchstart',e=>{pull=(!busy&&state.signedIn&&['blocked','devices'].includes(tab)&&window.scrollY<1&&e.touches.length===1)?e.touches[0].clientY:null;},{passive:true});
window.addEventListener('touchend',e=>{if(pull!==null&&e.changedTouches[0]?.clientY-pull>78&&window.scrollY<1) refresh();pull=null;},{passive:true});
render(); call('ready');
})();
