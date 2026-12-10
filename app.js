const API = (window.POLICE_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');
const $ = s => document.querySelector(s);
const sectors = [
 {key:'police',name:'الشرطة',desc:'النظام الرسمي والقيادة العامة للشرطة',icon:'✦'},
 {key:'special',name:'القوات الخاصة',desc:'بوابة مستقلة للعمليات وأفراد القوات الخاصة',icon:'⬡'},
 {key:'investigations',name:'المباحث العامة',desc:'نظام القضايا والتحقيقات والملفات',icon:'⌕'}
];
let token = sessionStorage.getItem('pc_token') || '';
let currentUser = null, activeSector = null, pendingSector = null;

async function api(path, options={}) {
 const res = await fetch(`${API}${path}`, { ...options, headers:{'Content-Type':'application/json', ...(token?{Authorization:`Bearer ${token}`} : {}), ...(options.headers||{}) }});
 const data = await res.json().catch(()=>({}));
 if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب');
 return data;
}
function show(id){ ['loginView','appView','sectorPanel'].forEach(x=>$('#'+x).classList.add('hidden')); $(id).classList.remove('hidden'); }
function roleName(role){return ({superadmin:'الإدارة العليا',sector_manager:'مسؤول قطاع',deputy:'نائب المسؤول',supervisor:'مشرف',member:'فرد'})[role]||role;}
function sectorName(key){return sectors.find(s=>s.key===key)?.name||'الإدارة العليا';}
function stat(label,value){return `<div class="stat"><span>${label}</span><b>${value}</b></div>`;}
function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

async function loadApp(){
 try{
  const data=await api('/api/me'); currentUser=data.user;
  $('#headerUser').textContent=`${currentUser.displayName} • ${roleName(currentUser.role)}`;
  $('#welcomeTitle').textContent=`مرحبًا، ${currentUser.displayName}`;
  $('#welcomeSub').textContent=`${roleName(currentUser.role)}${currentUser.sector?' — '+sectorName(currentUser.sector):''}`;
  show('appView'); $('#sectorPanel').classList.add('hidden');
  const visible=sectors.filter(s=>currentUser.role==='superadmin'||currentUser.sector===s.key);
  $('#sectorGrid').innerHTML=visible.map(s=>`<button class="sector-card" data-sector="${s.key}"><span class="sector-icon">${s.icon}</span><h3>${s.name}</h3><p>${s.desc}</p><small>الدخول إلى القطاع ←</small></button>`).join('');
  document.querySelectorAll('[data-sector]').forEach(b=>b.addEventListener('click',()=>openCode(b.dataset.sector)));
  if(currentUser.role==='superadmin'){
   $('#adminPanel').classList.remove('hidden');
   const d=await api('/api/admin/summary');
   $('#stats').innerHTML=stat('إجمالي الحسابات',d.users)+stat('الحسابات النشطة',d.activeUsers)+stat('التقارير المسجلة',d.reports);
   await loadUsers();
  }else{
   $('#adminPanel').classList.add('hidden');
   $('#stats').innerHTML=stat('القطاع',sectorName(currentUser.sector))+stat('الدور',roleName(currentUser.role))+stat('الحالة','نشط');
  }
 }catch(e){token='';sessionStorage.removeItem('pc_token');show('loginView');}
}
async function loadUsers(){
 const d=await api('/api/admin/users');
 $('#usersList').innerHTML='<h3>الحسابات العسكرية</h3>'+d.users.map(u=>`<div class="user-row"><div><b>${esc(u.displayName)}</b><small>${esc(u.username)} • ${esc(sectorName(u.sector))} • ${esc(roleName(u.role))} • ${esc(u.rank)}</small></div><button class="ghost" data-toggle="${u.id}" data-active="${!u.active}">${u.active?'تعطيل':'تفعيل'}</button></div>`).join('');
 document.querySelectorAll('[data-toggle]').forEach(b=>b.addEventListener('click',async()=>{try{await api(`/api/admin/users/${b.dataset.toggle}/status`,{method:'PATCH',body:JSON.stringify({active:b.dataset.active==='true'})});await loadUsers();}catch(e){alert(e.message)}}));
}
function openCode(key){pendingSector=key;$('#codeSectorName').textContent=sectorName(key);$('#codeError').textContent='';$('#codeForm').reset();$('#codeDialog').showModal();}
$('#cancelCode').addEventListener('click',()=>$('#codeDialog').close());
$('#codeForm').addEventListener('submit',async e=>{e.preventDefault();const code=new FormData(e.currentTarget).get('code');try{await api(`/api/sectors/${pendingSector}/enter`,{method:'POST',body:JSON.stringify({code})});$('#codeDialog').close();await openSector(pendingSector);}catch(err){$('#codeError').textContent=err.message;}});
async function openSector(key){
 activeSector=key;const d=await api(`/api/sectors/${key}/overview`);
 $('#sectorTitle').textContent=sectorName(key);$('#sectorDesc').textContent='مساحة العمل الخاصة بالقطاع — الوصول حسب الصلاحيات المعتمدة';
 $('#sectorStats').innerHTML=stat('الأفراد النشطون',d.memberCount)+stat('التقارير المعروضة',d.reports.length)+stat('صلاحيتك',roleName(currentUser.role));
 $('#reportsList').innerHTML='<h3>آخر التقارير</h3>'+(d.reports.length?d.reports.map(r=>`<article class="report-row"><b>${esc(r.title)}</b><p>${esc(r.body)}</p><small>${esc(r.authorName)} • ${new Date(r.createdAt).toLocaleString('ar-SA')}</small></article>`).join(''):'<p class="muted">لا توجد تقارير حتى الآن.</p>');
 $('#sectorPanel').classList.remove('hidden');$('#adminPanel').classList.add('hidden');$('#sectorGrid').classList.add('hidden');$('#stats').classList.add('hidden');
}
$('#backBtn').addEventListener('click',()=>{ $('#sectorPanel').classList.add('hidden');$('#sectorGrid').classList.remove('hidden');$('#stats').classList.remove('hidden');if(currentUser.role==='superadmin')$('#adminPanel').classList.remove('hidden');});
$('#reportForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api(`/api/sectors/${activeSector}/reports`,{method:'POST',body:JSON.stringify({title:f.get('title'),body:f.get('body')})});$('#reportMsg').textContent='تم حفظ التقرير.';e.currentTarget.reset();await openSector(activeSector);}catch(err){$('#reportMsg').textContent=err.message;}});
$('#sectorCodeForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api(`/api/admin/sectors/${f.get('sector')}/code`,{method:'POST',body:JSON.stringify({code:f.get('code')})});$('#sectorCodeMsg').textContent='تم تحديث رمز القطاع. احتفظ به لدى الأعضاء المصرح لهم فقط.';e.currentTarget.reset();}catch(err){$('#sectorCodeMsg').textContent=err.message;}});
$('#createUserForm').addEventListener('submit',async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));try{await api('/api/admin/users',{method:'POST',body:JSON.stringify(data)});$('#createUserMsg').textContent='تم إنشاء الحساب بنجاح.';e.currentTarget.reset();await loadUsers();}catch(err){$('#createUserMsg').textContent=err.message;}});
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();$('#loginError').textContent='';const f=new FormData(e.currentTarget);try{const d=await api('/api/auth/login',{method:'POST',body:JSON.stringify({username:f.get('username'),password:f.get('password')})});token=d.token;sessionStorage.setItem('pc_token',token);await loadApp();}catch(err){$('#loginError').textContent=err.message;}});
$('#logoutBtn').addEventListener('click',()=>{token='';currentUser=null;sessionStorage.removeItem('pc_token');$('#headerUser').textContent='';show('loginView');});
if(token)loadApp();else show('loginView');
