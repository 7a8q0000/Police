
(() => {
  'use strict';

  const API = String(window.POLICE_CONFIG?.API_BASE_URL || '').replace(/\/$/, '');
  const $ = s => document.querySelector(s);

  const sectors = [
    { key: 'police', name: 'الشرطة', desc: 'النظام الرسمي والقيادة العامة للشرطة', icon: '✦' },
    { key: 'special', name: 'القوات الخاصة', desc: 'بوابة مستقلة للعمليات وأفراد القوات الخاصة', icon: '⬡' },
    { key: 'investigations', name: 'المباحث العامة', desc: 'إدارة التحقيقات والملفات الأمنية', icon: '⌕' }
  ];

  const systems = [
    { key: 'officers', name: 'ملفات الأفراد', desc: 'بيانات ورتب وأرقام الأفراد', icon: '♙' },
    { key: 'duty', name: 'سجل المناوبات', desc: 'تسجيل الدخول والخروج من الخدمة', icon: '◷' },
    { key: 'wanted', name: 'قائمة المطلوبين', desc: 'إدارة المطلوبين وحالاتهم', icon: '⚑' },
    { key: 'points', name: 'نظام النقاط', desc: 'إضافة النقاط ومتابعة الترتيب', icon: '★' },
    { key: 'leaves', name: 'طلبات الإجازات', desc: 'رفع الطلبات ومراجعتها', icon: '▣' },
    { key: 'equipment', name: 'العهد والتجهيزات', desc: 'إدارة الأسلحة والمركبات', icon: '⌑' },
    { key: 'deployments', name: 'الانتشار والعمليات', desc: 'تنظيم الانتشار الميداني', icon: '⌖' },
    { key: 'audit', name: 'السجل الرقابي', desc: 'متابعة العمليات والتغييرات', icon: '≡' },
    { key: 'reports', name: 'التقارير', desc: 'رفع ومتابعة التقارير', icon: '▤' }
  ];

  let currentUser = null;
  let currentSector = null;
  let currentSystem = null;
  let currentOfficers = [];
  let currentWanted = [];
  let token = sessionStorage.getItem('police_token') || '';

  const roleNames = {
    superadmin: 'الإدارة العليا',
    sector_admin: 'مسؤول القطاع',
    sector_manager: 'مدير القطاع',
    deputy: 'نائب القطاع',
    supervisor: 'مشرف',
    member: 'فرد'
  };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  }[c]));

  const date = value => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('ar-SA');
  };

  const number = value => Number(value || 0).toLocaleString('ar-SA');

  function message(element, text, error = false) {
    if (!element) return;
    element.textContent = text || '';
    element.style.color = error ? '#f18b83' : '#d4b16a';
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${API}${path}`, {
      ...options,
      headers
    });

    let result = {};
    try {
      result = await response.json();
    } catch {}

    if (!response.ok) {
      const error = new Error(result.message || result.error || `خطأ في الاتصال (${response.status})`);
      error.status = response.status;
      throw error;
    }

    return result;
  }

  function dataOf(result) {
    return result?.data ?? result?.result ?? result;
  }

  function arrayOf(result, keys = []) {
    const data = dataOf(result);
    if (Array.isArray(data)) return data;
    for (const key of keys) {
      if (Array.isArray(data?.[key])) return data[key];
      if (Array.isArray(result?.[key])) return result[key];
    }
    return [];
  }

  function isSuperAdmin() {
    return currentUser?.role === 'superadmin';
  }

  function canManage() {
    return isSuperAdmin() ||
      ['sector_admin', 'sector_manager', 'deputy'].includes(currentUser?.role);
  }

  function sectorName(key) {
    return sectors.find(s => s.key === key)?.name || key;
  }

  function setHidden(selector, hidden) {
    const el = $(selector);
    if (el) el.classList.toggle('hidden', hidden);
  }

  function showView(view) {
    ['#loginView', '#appView'].forEach(s => setHidden(s, s !== view));
  }

  function resetSectorView() {
    currentSector = null;
    currentSystem = null;
    setHidden('#sectorPanel', true);
    setHidden('#systemView', true);
    setHidden('#legacyReports', true);
    setHidden('#systemGrid', false);
    setHidden('#appView', false);
  }

  async function loadApp() {
    if (!token) {
      showView('#loginView');
      return;
    }

    try {
      const result = await api('/api/me');
      currentUser = dataOf(result)?.user || dataOf(result);

      if (!currentUser) throw new Error('تعذر قراءة بيانات الحساب');

      showView('#appView');

      if ($('#headerUser')) {
        $('#headerUser').textContent =
          `${currentUser.displayName || currentUser.username} · ${roleNames[currentUser.role] || currentUser.role}`;
      }

      if ($('#welcomeTitle')) {
        $('#welcomeTitle').textContent = `مرحباً ${currentUser.displayName || currentUser.username}`;
      }

      if ($('#welcomeSub')) {
        $('#welcomeSub').textContent =
          `${roleNames[currentUser.role] || 'منتسب'} · ${sectorName(currentUser.sector)}`;
      }

      renderSectors();
      resetSectorView();

      if (isSuperAdmin()) {
        setHidden('#adminPanel', false);
        await loadAdmin();
      } else {
        setHidden('#adminPanel', true);
      }

    } catch (error) {
      console.error(error);

      if ([401, 403].includes(error.status)) {
        token = '';
        sessionStorage.removeItem('police_token');
        currentUser = null;
        showView('#loginView');
        message($('#loginError'), 'انتهت الجلسة، سجل الدخول من جديد.', true);
      } else {
        showView('#appView');
        message($('#loginError'), error.message, true);
      }
    }
  }

  function renderSectors() {
    const grid = $('#sectorGrid');
    if (!grid) return;

    const available = isSuperAdmin()
      ? sectors
      : sectors.filter(s => s.key === currentUser?.sector);

    grid.innerHTML = available.map(s => `
      <button class="sector-card" type="button" data-sector="${esc(s.key)}">
        <span class="sector-icon">${s.icon}</span>
        <h3>${esc(s.name)}</h3>
        <p>${esc(s.desc)}</p>
        <small>الدخول إلى القطاع ←</small>
      </button>
    `).join('');
  }

  async function loadAdmin() {
    try {
      const [summaryResult, usersResult] = await Promise.all([
        api('/api/admin/summary'),
        api('/api/admin/users')
      ]);

      const summary = dataOf(summaryResult) || {};
      const users = arrayOf(usersResult, ['users']);

      if ($('#stats')) {
        $('#stats').innerHTML = `
          <div class="stat"><span>إجمالي الأفراد</span><b>${number(summary.users ?? users.length)}</b></div>
          <div class="stat"><span>الأفراد النشطون</span><b>${number(summary.activeUsers)}</b></div>
          <div class="stat"><span>التقارير</span><b>${number(summary.reports)}</b></div>
          <div class="stat"><span>المطلوبون</span><b>${number(summary.wanted)}</b></div>
          <div class="stat"><span>طلبات الإجازة المعلقة</span><b>${number(summary.pendingLeaves)}</b></div>
        `;
      }

      renderUsers(users);
    } catch (error) {
      console.error('Admin:', error);
      if ($('#usersList')) {
        $('#usersList').textContent = `تعذر تحميل بيانات الإدارة: ${error.message}`;
      }
    }
  }

  function renderUsers(users) {
    const list = $('#usersList');
    if (!list) return;

    if (!users.length) {
      list.textContent = 'لا يوجد أفراد مسجلون.';
      return;
    }

    list.innerHTML = users.map(user => `
      <div class="user-row">
        <div>
          <b>${esc(user.displayName || user.username)}</b>
          <small>
            ${esc(user.username)} · ${esc(roleNames[user.role] || user.role)}
            · ${esc(sectorName(user.sector))}
          </small>
        </div>
        <button class="ghost" type="button"
          data-toggle-user="${esc(user._id)}"
          data-active="${user.active ? 'true' : 'false'}">
          ${user.active ? 'تعطيل' : 'تفعيل'}
        </button>
      </div>
    `).join('');
  }

  async function login(event) {
    event.preventDefault();
    message($('#loginError'), 'جارٍ تسجيل الدخول...');

    try {
      const result = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: $('#username')?.value.trim(),
          password: $('#password')?.value
        })
      });

      const data = dataOf(result);
      token = data.token;
      if (!token) throw new Error('لم يتم استلام رمز الدخول');

      sessionStorage.setItem('police_token', token);
      $('#password').value = '';
      await loadApp();

    } catch (error) {
      message($('#loginError'), error.message, true);
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {}

    token = '';
    currentUser = null;
    currentSector = null;
    currentSystem = null;
    sessionStorage.removeItem('police_token');
    showView('#loginView');
    setHidden('#sectorPanel', true);
    message($('#loginError'), '');
  }

  function openCodeDialog(sector) {
    const dialog = $('#codeDialog');
    if (!dialog) return;

    $('#codeSectorName').textContent = sectorName(sector);
    $('#codeError').textContent = '';
    $('#codeForm').dataset.sector = sector;
    $('#codeForm').reset();

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  async function enterSector(sector, code) {
    try {
      await api(`/api/sectors/${sector}/enter`, {
        method: 'POST',
        body: JSON.stringify({ code })
      });

      currentSector = sector;
      currentSystem = null;

      if ($('#sectorTitle')) $('#sectorTitle').textContent = sectorName(sector);
      if ($('#sectorDesc')) $('#sectorDesc').textContent = 'أنظمة القطاع وإدارته الداخلية';

      setHidden('#sectorPanel', false);
      setHidden('#systemView', true);
      setHidden('#legacyReports', true);
      setHidden('#systemGrid', false);
      setHidden('#adminPanel', !isSuperAdmin());

      renderSystems();
      await loadSectorOverview();

    } catch (error) {
      message($('#codeError'), error.message, true);
    }
  }

  async function loadSectorOverview() {
    if (!currentSector) return;

    try {
      const result = await api(`/api/sectors/${currentSector}/overview`);
      const data = dataOf(result) || {};

      if ($('#sectorStats')) {
        $('#sectorStats').innerHTML = `
          <div class="stat"><span>عدد الأفراد</span><b>${number(data.memberCount)}</b></div>
          <div class="stat"><span>التقارير</span><b>${number(data.reports?.length ?? data.reportCount)}</b></div>
          <div class="stat"><span>المطلوبون</span><b>${number(data.wantedCount)}</b></div>
          <div class="stat"><span>المناوبون الآن</span><b>${number(data.onDuty)}</b></div>
          <div class="stat"><span>طلبات الإجازة المعلقة</span><b>${number(data.pendingLeaves)}</b></div>
        `;
      }

      renderReports(data.reports || []);
    } catch (error) {
      console.error(error);
      if ($('#sectorStats')) $('#sectorStats').textContent = error.message;
    }
  }

  function renderSystems() {
    const grid = $('#systemGrid');
    if (!grid) return;

    grid.innerHTML = systems.map(s => `
      <button class="sector-card" type="button" data-system="${esc(s.key)}">
        <span class="sector-icon">${s.icon}</span>
        <h3>${esc(s.name)}</h3>
        <p>${esc(s.desc)}</p>
        <small>فتح النظام ←</small>
      </button>
    `).join('');
  }

  async function openSystem(system) {
    currentSystem = system;

    setHidden('#systemGrid', true);
    setHidden('#systemView', false);
    setHidden('#legacyReports', system === 'reports');

    if ($('#systemTitle')) {
      $('#systemTitle').textContent =
        systems.find(s => s.key === system)?.name || 'النظام';
    }

    const content = $('#systemContent');
    if (content) content.innerHTML = '<p class="muted">جارٍ تحميل البيانات...</p>';

    if (system === 'reports') {
      setHidden('#legacyReports', false);
      await loadSectorOverview();
      return;
    }

    await refreshCurrentSystem();
  }

  async function refreshCurrentSystem() {
    if (!currentSector || !currentSystem) return;

    const content = $('#systemContent');
    if (!content) return;

    content.innerHTML = '<p class="muted">جارٍ تحديث البيانات...</p>';

    try {
      switch (currentSystem) {
        case 'officers': await renderOfficers(); break;
        case 'duty': await renderDuty(); break;
        case 'wanted': await renderWanted(); break;
        case 'points': await renderPoints(); break;
        case 'leaves': await renderLeaves(); break;
        case 'equipment': await renderEquipment(); break;
        case 'deployments': await renderDeployments(); break;
        case 'audit': await renderAudit(); break;
      }
    } catch (error) {
      content.innerHTML = `<p class="error">${esc(error.message)}</p>
        <button class="ghost" type="button" data-refresh>إعادة المحاولة</button>`;
    }
  }

  function formField(name, label, type = 'text', required = true) {
    return `
      <label>${esc(label)}
        <input name="${esc(name)}" type="${esc(type)}"
          ${required ? 'required' : ''}>
      </label>
    `;
  }

  function renderReports(reports) {
    const list = $('#reportsList');
    if (!list) return;

    if (!reports.length) {
      list.innerHTML = '<p class="muted">لا توجد تقارير حتى الآن.</p>';
      return;
    }

    list.innerHTML = reports.map(r => `
      <div class="report-row">
        <b>${esc(r.title || 'تقرير')}</b>
        <p>${esc(r.content || r.description || '')}</p>
        <small>${esc(r.authorName || r.createdByName || 'غير معروف')} · ${date(r.createdAt)}</small>
      </div>
    `).join('');
  }

  async function renderOfficers() {
    const result = await api(`/api/sectors/${currentSector}/officers`);
    currentOfficers = arrayOf(result, ['officers', 'users']);
    const content = $('#systemContent');

    content.innerHTML = `
      ${currentOfficers.length ? currentOfficers.map(o => `
        <div class="report-row">
          <b>${esc(o.displayName || o.username)}</b>
          <p>الرتبة: ${esc(o.rank || 'بدون رتبة')}
            · الرقم العسكري: ${esc(o.badge || '—')}</p>
          <small>القسم: ${esc(o.department || '—')} · ${esc(o.active ? 'نشط' : 'غير نشط')}</small>
          ${canManage() ? `
            <button class="ghost" type="button" data-edit-officer="${esc(o._id)}">تعديل البيانات</button>
          ` : ''}
        </div>
      `).join('') : '<p class="muted">لا يوجد أفراد في هذا القطاع.</p>'}
      <div id="officerEditArea"></div>
    `;

  }

  function editOfficer(id) {
    const officer = currentOfficers.find(o => o._id === id);
    if (!officer) return;

    $('#officerEditArea').innerHTML = `
      <form id="officerEditForm" class="report-form" data-id="${esc(id)}">
        <h3>تعديل بيانات الفرد</h3>
        ${formField('displayName', 'الاسم', 'text')}
        ${formField('rank', 'الرتبة')}
        ${formField('badge', 'الرقم العسكري')}
        ${formField('department', 'القسم', 'text', false)}
        ${formField('discordName', 'اسم ديسكورد', 'text', false)}
        <button class="primary" type="submit">حفظ التعديلات</button>
      </form>
    `;

    const form = $('#officerEditForm');
    ['displayName', 'rank', 'badge', 'department', 'discordName'].forEach(k => {
      if (form.elements[k]) form.elements[k].value = officer[k] || '';
    });
  }

  async function saveOfficer(event) {
    event.preventDefault();
    const form = event.target;
    const id = form.dataset.id;
    const body = Object.fromEntries(new FormData(form).entries());

    await api(`/api/sectors/${currentSector}/officers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    });

    await refreshCurrentSystem();
  }

  async function renderDuty() {
    const [mineResult, historyResult] = await Promise.all([
      api(`/api/sectors/${currentSector}/duty/me`),
      canManage()
        ? api(`/api/sectors/${currentSector}/duty`)
        : Promise.resolve(null)
    ]);

    const mine = dataOf(mineResult) || {};
    const active = mine.active || mine.duty || mine;
    const isOnDuty = !!(active && (active.startedAt || active._id) && !active.endedAt);
    const history = historyResult ? arrayOf(historyResult, ['duties', 'history']) : [];

    $('#systemContent').innerHTML = `
      <div class="report-form">
        <h3>حالة مناوبتك</h3>
        <p>${isOnDuty ? 'أنت مسجل في الخدمة حالياً.' : 'أنت خارج الخدمة حالياً.'}</p>
        ${isOnDuty ? `<p>بداية المناوبة: ${date(active.startedAt)}</p>` : ''}
        <button class="primary" type="button" data-duty="${isOnDuty ? 'stop' : 'start'}">
          ${isOnDuty ? 'إنهاء المناوبة' : 'بدء المناوبة'}
        </button>
      </div>
      ${canManage() ? `
        <h3>سجل مناوبات القطاع</h3>
        ${history.map(d => `
          <div class="report-row">
            <b>${esc(d.officerName || 'فرد')}</b>
            <p>البداية: ${date(d.startedAt)} · النهاية: ${date(d.endedAt)}</p>
            <small>المدة: ${number(d.durationMinutes)} دقيقة</small>
          </div>
        `).join('') || '<p class="muted">لا توجد مناوبات مسجلة.</p>'}
      ` : ''}
    `;
  }

  async function dutyAction(action) {
    await api(`/api/sectors/${currentSector}/duty/${action}`, {
      method: 'POST',
      body: JSON.stringify({})
    });
    await refreshCurrentSystem();
  }

  async function renderWanted() {
    const result = await api(`/api/sectors/${currentSector}/wanted`);
    currentWanted = arrayOf(result, ['wanted', 'records']);

    $('#systemContent').innerHTML = `
      ${canManage() ? `
        <form id="wantedForm" class="report-form">
          <h3>إضافة مطلوب</h3>
          ${formField('name', 'اسم المطلوب')}
          ${formField('crime', 'التهمة')}
          ${formField('bounty', 'المكافأة', 'number', false)}
          ${formField('imageUrl', 'رابط الصورة', 'url', false)}
          <button class="primary" type="submit">إضافة إلى القائمة</button>
        </form>
      ` : ''}
      ${currentWanted.map(w => `
        <div class="report-row">
          <b>${esc(w.name)}</b>
          <p>التهمة: ${esc(w.crime || '—')} · المكافأة: ${number(w.bounty)}</p>
          <small>الحالة: ${esc(w.status || 'wanted')} · ${date(w.createdAt)}</small>
          ${canManage() ? `
            <select data-wanted-status="${esc(w._id)}">
              <option value="wanted" ${w.status === 'wanted' ? 'selected' : ''}>مطلوب</option>
              <option value="arrested" ${w.status === 'arrested' ? 'selected' : ''}>تم القبض</option>
              <option value="cleared" ${w.status === 'cleared' ? 'selected' : ''}>تمت التبرئة</option>
            </select>
          ` : ''}
        </div>
      `).join('') || '<p class="muted">قائمة المطلوبين فارغة.</p>'}
    `;
  }

  async function addWanted(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());
    body.bounty = Number(body.bounty || 0);

    await api(`/api/sectors/${currentSector}/wanted`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    await refreshCurrentSystem();
  }

  async function updateWanted(id, status) {
    await api(`/api/sectors/${currentSector}/wanted/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    await refreshCurrentSystem();
  }

  async function renderPoints() {
    const result = await api(`/api/sectors/${currentSector}/points`);
    const data = dataOf(result) || {};
    const officers = data.leaderboard || data.officers || [];
    const entries = data.entries || data.points || [];

    $('#systemContent').innerHTML = `
      ${canManage() ? `
        <form id="pointsForm" class="report-form">
          <h3>إضافة نقاط لفرد</h3>
          <label>الفرد
            <select name="userId" required>
              <option value="">اختر الفرد</option>
              ${currentOfficers.map(o => `
                <option value="${esc(o._id)}">${esc(o.displayName || o.username)}</option>
              `).join('')}
            </select>
          </label>
          ${formField('amount', 'عدد النقاط', 'number')}
          ${formField('reason', 'سبب الإضافة')}
          <button class="primary" type="submit">إضافة النقاط</button>
        </form>
      ` : ''}
      <h3>ترتيب الأفراد</h3>
      ${officers.map((o, i) => `
        <div class="report-row">
          <b>${number(i + 1)}. ${esc(o.officerName || o.displayName || o.username)}</b>
          <small>النقاط: ${number(o.total ?? o.points ?? o.amount)}</small>
        </div>
      `).join('') || '<p class="muted">لا توجد نقاط مسجلة.</p>'}
      <h3>آخر العمليات</h3>
      ${entries.map(e => `
        <div class="report-row">
          <b>${esc(e.officerName || 'فرد')} · ${number(e.amount)} نقطة</b>
          <p>${esc(e.reason || '—')}</p>
          <small>${date(e.createdAt)}</small>
        </div>
      `).join('') || '<p class="muted">لا توجد عمليات.</p>'}
    `;
  }

  async function addPoints(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());
    body.amount = Number(body.amount);

    await api(`/api/sectors/${currentSector}/points`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    await refreshCurrentSystem();
  }

  async function renderLeaves() {
    const result = await api(`/api/sectors/${currentSector}/leaves`);
    const leaves = arrayOf(result, ['leaves', 'requests']);

    $('#systemContent').innerHTML = `
      <form id="leaveForm" class="report-form">
        <h3>طلب إجازة</h3>
        ${formField('reason', 'سبب الإجازة')}
        ${formField('startDate', 'تاريخ البداية', 'date')}
        ${formField('endDate', 'تاريخ النهاية', 'date')}
        <button class="primary" type="submit">إرسال الطلب</button>
      </form>
      <h3>طلبات الإجازات</h3>
      ${leaves.map(l => `
        <div class="report-row">
          <b>${esc(l.officerName || 'فرد')}</b>
          <p>${esc(l.reason || '')}</p>
          <small>${date(l.startDate)} إلى ${date(l.endDate)} · الحالة: ${esc(l.status)}</small>
          ${canManage() && l.status === 'pending' ? `
            <button class="primary" type="button" data-leave="${esc(l._id)}" data-status="approved">موافقة</button>
            <button class="ghost" type="button" data-leave="${esc(l._id)}" data-status="rejected">رفض</button>
          ` : ''}
        </div>
      `).join('') || '<p class="muted">لا توجد طلبات إجازة.</p>'}
    `;
  }

  async function addLeave(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());

    await api(`/api/sectors/${currentSector}/leaves`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    await refreshCurrentSystem();
  }

  async function reviewLeave(id, status) {
    await api(`/api/sectors/${currentSector}/leaves/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    await refreshCurrentSystem();
  }

  async function renderEquipment() {
    const result = await api(`/api/sectors/${currentSector}/equipment`);
    const items = arrayOf(result, ['equipment', 'items']);

    $('#systemContent').innerHTML = `
      ${canManage() ? `
        <form id="equipmentForm" class="report-form">
          <h3>إضافة عهدة أو تجهيز</h3>
          <label>النوع
            <select name="type" required>
              <option value="weapon">سلاح</option>
              <option value="vehicle">مركبة</option>
            </select>
          </label>
          ${formField('name', 'اسم التجهيز')}
          ${formField('description', 'الوصف', 'text', false)}
          ${formField('requiredRank', 'الرتبة المطلوبة', 'text', false)}
          ${formField('imageUrl', 'رابط الصورة', 'url', false)}
          <button class="primary" type="submit">إضافة</button>
        </form>
      ` : ''}
      ${items.map(item => `
        <div class="report-row">
          <b>${esc(item.name)}</b>
          <p>${esc(item.type === 'vehicle' ? 'مركبة' : 'سلاح')} · ${esc(item.description || '')}</p>
          <small>الرتبة المطلوبة: ${esc(item.requiredRank || 'الجميع')} · ${item.active ? 'متاح' : 'غير متاح'}</small>
          ${canManage() ? `
            <button class="ghost" type="button"
              data-equipment="${esc(item._id)}"
              data-active="${item.active ? 'true' : 'false'}">
              ${item.active ? 'إيقاف' : 'تفعيل'}
            </button>
          ` : ''}
        </div>
      `).join('') || '<p class="muted">لا توجد تجهيزات مسجلة.</p>'}
    `;
  }

  async function addEquipment(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());

    await api(`/api/sectors/${currentSector}/equipment`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    await refreshCurrentSystem();
  }

  async function toggleEquipment(id, active) {
    await api(`/api/sectors/${currentSector}/equipment/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !active })
    });
    await refreshCurrentSystem();
  }

  async function renderDeployments() {
    const result = await api(`/api/sectors/${currentSector}/deployments`);
    const deployments = arrayOf(result, ['deployments', 'items']);

    $('#systemContent').innerHTML = `
      ${canManage() ? `
        <form id="deploymentForm" class="report-form">
          <h3>إضافة انتشار أو عملية</h3>
          ${formField('title', 'عنوان العملية')}
          ${formField('location', 'الموقع')}
          <label>التفاصيل
            <textarea name="details" rows="3"></textarea>
          </label>
          ${formField('assignedTo', 'الأفراد المكلفون', 'text', false)}
          <button class="primary" type="submit">نشر العملية</button>
        </form>
      ` : ''}
      ${deployments.map(d => `
        <div class="report-row">
          <b>${esc(d.title)}</b>
          <p>الموقع: ${esc(d.location || '—')}</p>
          <p>${esc(d.details || '')}</p>
          <small>المكلفون: ${esc(d.assignedTo || '—')} · ${date(d.createdAt)}</small>
          ${canManage() ? `
            <button class="ghost" type="button" data-delete-deployment="${esc(d._id)}">حذف</button>
          ` : ''}
        </div>
      `).join('') || '<p class="muted">لا توجد عمليات منشورة.</p>'}
    `;
  }

  async function addDeployment(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());

    await api(`/api/sectors/${currentSector}/deployments`, {
      method: 'POST',
      body: JSON.stringify(body)
    });
    await refreshCurrentSystem();
  }

  async function deleteDeployment(id) {
    await api(`/api/sectors/${currentSector}/deployments/${id}`, {
      method: 'DELETE'
    });
    await refreshCurrentSystem();
  }

  async function renderAudit() {
    if (!canManage()) throw new Error('ليس لديك صلاحية لعرض السجل الرقابي');

    const result = await api(`/api/sectors/${currentSector}/audit`);
    const logs = arrayOf(result, ['logs', 'audit']);

    $('#systemContent').innerHTML = logs.map(log => `
      <div class="report-row">
        <b>${esc(log.action || log.event || 'عملية')}</b>
        <p>${esc(log.description || log.details || '')}</p>
        <small>${esc(log.actorName || log.username || 'النظام')} · ${date(log.createdAt)}</small>
      </div>
    `).join('') || '<p class="muted">لا توجد سجلات حتى الآن.</p>';
  }

  async function createUser(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());

    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(body)
      });

      message($('#createUserMsg'), 'تم إنشاء الحساب بنجاح.');
      event.target.reset();
      await loadAdmin();
    } catch (error) {
      message($('#createUserMsg'), error.message, true);
    }
  }

  async function toggleUser(id, active) {
    await api(`/api/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !active })
    });
    await loadAdmin();
  }

  async function setSectorCode(event) {
    event.preventDefault();
    const form = event.target;
    const sector = form.elements.sector.value;
    const code = form.elements.code.value;

    try {
      await api(`/api/admin/sectors/${sector}/code`, {
        method: 'POST',
        body: JSON.stringify({ code })
      });

      message($('#sectorCodeMsg'), 'تم تحديث رمز القطاع.');
      form.reset();
    } catch (error) {
      message($('#sectorCodeMsg'), error.message, true);
    }
  }

  async function submitReport(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target).entries());

    try {
      await api(`/api/sectors/${currentSector}/reports`, {
        method: 'POST',
        body: JSON.stringify(body)
      });

      message($('#reportMsg'), 'تم إرسال التقرير بنجاح.');
      event.target.reset();
      await loadSectorOverview();
    } catch (error) {
      message($('#reportMsg'), error.message, true);
    }
  }

  function bindEvents() {
    $('#loginForm')?.addEventListener('submit', login);
    $('#logoutBtn')?.addEventListener('click', logout);
    $('#createUserForm')?.addEventListener('submit', createUser);
    $('#sectorCodeForm')?.addEventListener('submit', setSectorCode);
    $('#reportForm')?.addEventListener('submit', submitReport);

    $('#sectorGrid')?.addEventListener('click', event => {
      const card = event.target.closest('[data-sector]');
      if (card) openCodeDialog(card.dataset.sector);
    });

    $('#codeForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const sector = event.target.dataset.sector;
      await enterSector(sector, $('#codeForm').elements.code.value);
    });

    $('#cancelCode')?.addEventListener('click', () => {
      $('#codeDialog')?.close?.();
    });

    $('#codeDialog')?.addEventListener('close', () => {
      $('#codeError').textContent = '';
    });

    $('#systemGrid')?.addEventListener('click', event => {
      const card = event.target.closest('[data-system]');
      if (card) openSystem(card.dataset.system);
    });

    $('#systemBackBtn')?.addEventListener('click', () => {
      currentSystem = null;
      setHidden('#systemView', true);
      setHidden('#legacyReports', true);
      setHidden('#systemGrid', false);
    });

    $('#backBtn')?.addEventListener('click', () => {
      resetSectorView();
      renderSectors();
      if (isSuperAdmin()) setHidden('#adminPanel', false);
    });

    $('#systemContent')?.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;

      try {
        if (button.hasAttribute('data-refresh')) await refreshCurrentSystem();
        else if (button.dataset.editOfficer) editOfficer(button.dataset.editOfficer);
        else if (button.dataset.duty) await dutyAction(button.dataset.duty);
        else if (button.dataset.leave) await reviewLeave(button.dataset.leave, button.dataset.status);
        else if (button.dataset.equipment) {
          await toggleEquipment(button.dataset.equipment, button.dataset.active === 'true');
        }
        else if (button.dataset.deleteDeployment) {
          if (confirm('هل تريد حذف هذه العملية؟')) {
            await deleteDeployment(button.dataset.deleteDeployment);
          }
        }
      } catch (error) {
        alert(error.message);
      }
    });

    $('#systemContent')?.addEventListener('change', async event => {
      const select = event.target.closest('[data-wanted-status]');
      if (!select) return;

      try {
        await updateWanted(select.dataset.wantedStatus, select.value);
      } catch (error) {
        alert(error.message);
      }
    });

    $('#systemContent')?.addEventListener('submit', async event => {
      const form = event.target;
      try {
        if (form.id === 'officerEditForm') await saveOfficer(event);
        else if (form.id === 'wantedForm') await addWanted(event);
        else if (form.id === 'pointsForm') await addPoints(event);
        else if (form.id === 'leaveForm') await addLeave(event);
        else if (form.id === 'equipmentForm') await addEquipment(event);
        else if (form.id === 'deploymentForm') await addDeployment(event);
      } catch (error) {
        alert(error.message);
      }
    });

    $('#usersList')?.addEventListener('click', async event => {
      const button = event.target.closest('[data-toggle-user]');
      if (!button) return;

      try {
        await toggleUser(
          button.dataset.toggleUser,
          button.dataset.active === 'true'
        );
      } catch (error) {
        alert(error.message);
      }
    });
  }

  function init() {
    if (!API) {
      console.error('POLICE_CONFIG.API_BASE_URL غير مضبوط');
      message($('#loginError'), 'رابط الخادم غير مضبوط في config.js', true);
      return;
    }

    bindEvents();
    loadApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
