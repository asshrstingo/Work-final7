(function(){
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  const byId = id => document.getElementById(id);

  // --- PWA ---
  const installBtn = byId('installBtn');
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (installBtn) installBtn.style.display='inline-block'; });
  installBtn && installBtn.addEventListener('click', async () => { if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; installBtn.style.display='none'; });
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js'); }

  // --- Toast ---
  const toastEl = byId('toast');
  function toast(msg){ toastEl.textContent=msg; toastEl.classList.remove('hidden'); setTimeout(()=>toastEl.classList.add('hidden'), 1500); }

  // --- SafeStorage (بدون لافتات أو فحص "سري") ---
  let canPersist = true;
  try{ const t='__t'; localStorage.setItem(t,'1'); localStorage.removeItem(t); }catch(e){ canPersist=false; }
  const memStore = {};
  const SafeStorage = {
    getItem:k=>{ try{ return canPersist ? localStorage.getItem(k) : (memStore[k] ?? null); }catch{ return null; } },
    setItem:(k,v)=>{ try{ if(canPersist) localStorage.setItem(k,v); else memStore[k]=v; return true; }catch{ return false; } },
    removeItem:k=>{ try{ if(canPersist) localStorage.removeItem(k); else delete memStore[k]; }catch{} },
    keys:()=>{ const arr=[]; if(canPersist){ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k) arr.push(k); } } else { for(const k in memStore) arr.push(k); } return arr; }
  };

  // --- Helpers ---
  const DIGIT_MAP={'٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9'};
  const normalizeDigits = s => String(s).replace(/[٠-٩۰-۹]/g, ch => DIGIT_MAP[ch] ?? ch);
  const normalizeNumericInput = el => el && el.addEventListener('input', ()=>{ const cur=el.value, norm=normalizeDigits(cur); if(cur!==norm){ const p=el.selectionStart; el.value=norm; try{ el.setSelectionRange(p,p);}catch{} } });
  const slugify = s => (s||'').trim().toLowerCase().replace(/\s+/g,'-').replace(/[^-\w\u0590-\u05FF\u0600-\u06FF]/g,'');

  // --- Keys ---
  const APP_PREFIX = 'attendance_v7_4_0';
  const WORKERS_KEY = 'attendance_v6_3::workers';
  const SITES_KEY = 'attendance_v6_3::sites';
  const LAST_CTX_KEY = `${APP_PREFIX}::last_context`;
  const storageKey = ctx => ctx.slug ? `${APP_PREFIX}::${ctx.mode}::${ctx.slug}` : null;

  // --- UI refs ---
  const newWorkerName = byId('newWorkerName'); const addWorkerBtn = byId('addWorkerBtn');
  const newSiteName = byId('newSiteName'); const addSiteBtn = byId('addSiteBtn');
  const quickWorkerSelect = byId('quickWorkerSelect'); const quickSiteSelect = byId('quickSiteSelect');
  const workersList = byId('workersList'); const sitesList = byId('sitesList'); const siteAllSelect = byId('siteAllSelect');
  const modeRadios = document.querySelectorAll('input[name="mode"]'); const sitePickerRow = byId('sitePickerRow');
  const namesDatalist = byId('namesDatalist'); const entryNameEl = byId('entryName'); const entrySiteSelect = byId('entrySiteSelect');
  const entryDefaultCountEl = byId('entryDefaultCount');
  const enterBtn = byId('enterBtn'); const entryError = byId('entryError');
  const contextBar = byId('contextBar'); const contextText = byId('contextText'); const switchBtn = byId('switchBtn'); const exitBtn = byId('exitBtn');
  const monthEl = byId('month'); const yearEl = byId('year'); const defaultWageEl = byId('defaultWage');
  const tableContainer = byId('tableContainer'); const grandTotalEl = byId('grandTotal'); const extraSummaryEl = byId('extraSummary');

  [entryDefaultCountEl, monthEl, yearEl, defaultWageEl].forEach(el=>el && normalizeNumericInput(el));

  // --- Registries ---
  function loadWorkers(){ try{return JSON.parse(SafeStorage.getItem(WORKERS_KEY)||'[]')}catch{return[]} }
  function saveWorkers(list){ SafeStorage.setItem(WORKERS_KEY, JSON.stringify(list)); }
  function loadSites(){ try{return JSON.parse(SafeStorage.getItem(SITES_KEY)||'[]')}catch{return[]} }
  function saveSites(list){ SafeStorage.setItem(SITES_KEY, JSON.stringify(list)); }

  function refreshDatalist(){
    const mode = [...modeRadios].find(r=>r.checked)?.value || 'worker';
    const items = (mode==='worker') ? loadWorkers() : loadSites();
    namesDatalist.innerHTML = items.map(n=>`<option value="${n}"></option>`).join('');
  }
  function refreshQuickSelects(){
    const workers = loadWorkers(), sites = loadSites();
    quickWorkerSelect.innerHTML = `<option value="">— اختر عاملاً —</option>` + workers.map(n=>`<option>${n}</option>`).join('');
    quickSiteSelect.innerHTML = `<option value="">— اختر مكانًا —</option>` + sites.map(n=>`<option>${n}</option>`).join('');
    siteAllSelect.innerHTML = `<option value="">— اختر —</option>` + sites.map(n=>`<option>${n}</option>`).join('');
    entrySiteSelect.innerHTML = `<option value="">— اختر —</option>` + sites.map(n=>`<option>${n}</option>`).join('');
  }
  function renderWorkersList(){
    workersList.innerHTML='';
    loadWorkers().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name" data-name="${name}" title="اضغط للدخول">${name}</span>
        <button class="enter" data-name="${name}">دخول</button>
        <button class="delete">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadWorkers(); list.splice(idx,1); saveWorkers(list); renderWorkersList(); refreshQuickSelects(); refreshDatalist(); toast('حُذف العامل');
      });
      workersList.appendChild(li);
    });
  }
  function renderSitesList(){
    sitesList.innerHTML='';
    loadSites().forEach((name, idx)=>{
      const li = document.createElement('li');
      li.innerHTML = `<span class="chip-name">${name}</span>
        <button class="delete">حذف</button>`;
      li.querySelector('.delete').addEventListener('click', ()=>{
        const list = loadSites(); list.splice(idx,1); saveSites(list); renderSitesList(); refreshQuickSelects(); refreshDatalist(); toast('حُذف المكان');
      });
      sitesList.appendChild(li);
    });
  }

  // إضافة
  function addWorker(name){
    name = (name||'').trim();
    if(!name){ toast('أدخل اسم العامل'); return; }
    const list = loadWorkers();
    if(list.includes(name)){ toast('الاسم موجود مسبقًا'); return; }
    list.push(name); saveWorkers(list);
    renderWorkersList(); refreshQuickSelects(); refreshDatalist(); toast('تمت إضافة العامل');
  }
  function addSite(name){
    name = (name||'').trim();
    if(!name){ toast('أدخل اسم المكان'); return; }
    const list = loadSites();
    if(list.includes(name)){ toast('المكان موجود مسبقًا'); return; }
    list.push(name); saveSites(list);
    renderSitesList(); refreshQuickSelects(); refreshDatalist(); toast('تمت إضافة المكان');
  }
  addWorkerBtn.addEventListener('click', ()=>{ addWorker(newWorkerName.value); newWorkerName.value=''; newWorkerName.focus(); });
  newWorkerName.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ addWorkerBtn.click(); } });
  addSiteBtn.addEventListener('click', ()=>{ addSite(newSiteName.value); newSiteName.value=''; newSiteName.focus(); });
  newSiteName.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ addSiteBtn.click(); } });

  // اختيار سريع — دخول تلقائي
  quickWorkerSelect.addEventListener('change', ()=>{
    const name = quickWorkerSelect.value || '';
    if(name){ setContext('worker', name); buildOrLoad(); toast('تم فتح عامل: '+name); }
  });
  quickSiteSelect.addEventListener('change', ()=>{
    const name = quickSiteSelect.value || '';
    if(name){ setContext('site', name); buildOrLoad(); toast('تم فتح مكان: '+name); }
  });

  // تبديل وضع الإدخال يحدث قائمة الاقتراحات
  modeRadios.forEach(r => r.addEventListener('change', ()=>{
    const mode = r.value;
    sitePickerRow.classList.toggle('hidden', mode!=='site');
    refreshDatalist();
  }));

  // Context
  let ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' };
  function setContext(mode, name, defCount=0, siteName=''){
    ctx.mode = mode; ctx.name = name; ctx.slug = slugify(name); ctx.defaultCount = +normalizeDigits(defCount)||0; ctx.siteForSiteMode = siteName||'';
    if(!ctx.slug){ toast('الاسم غير صالح'); return false; }
    contextText.textContent = (ctx.mode==='worker'?'عامل رئيسي: ':'مكان عمل: ') + ctx.name;
    contextBar.classList.remove('hidden');
    SafeStorage.setItem(LAST_CTX_KEY, JSON.stringify({mode:ctx.mode, name:ctx.name, slug:ctx.slug}));
    return true;
  }
  function clearContext(){ contextBar.classList.add('hidden'); ctx = { mode:'worker', name:'', slug:'', defaultCount:0, siteForSiteMode:'' }; SafeStorage.removeItem(LAST_CTX_KEY); }

  // دخول يدوي/تلقائي
  enterBtn.addEventListener('click', ()=>{
    entryError.textContent='';
    const mode = [...modeRadios].find(r=>r.checked)?.value || 'worker';
    const name = (entryNameEl.value || '').trim();
    const defCount = +normalizeDigits(entryDefaultCountEl.value||'0')||0;
    if(!name){ entryError.textContent='اكتب الاسم أولاً'; return; }
    const siteName = (mode==='site') ? (entrySiteSelect.value || name) : '';
    if(setContext(mode, name, defCount, siteName)){ buildOrLoad(); }
  });
  entryNameEl.addEventListener('change', ()=>{
    const mode = [...modeRadios].find(r=>r.checked)?.value || 'worker';
    const name = (entryNameEl.value || '').trim();
    if(name){ if(setContext(mode, name)){ buildOrLoad(); } }
  });

  // قوائم الشيب — فتح بالضغط
  workersList.addEventListener('click', (e)=>{
    const t=e.target;
    if(t.classList.contains('chip-name') || t.classList.contains('enter')){
      const name = t.getAttribute('data-name') || t.textContent;
      if(setContext('worker', name)){ buildOrLoad(); toast('فُتح جدول '+name); }
    }
  });

  // جدول
  function weekdayName(d){ return ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getDay()]; }
  function siteDropdownHtml(){ const names=loadSites(); const opts=['<option value="">— اختر —</option>',...names.map(n=>`<option>${n}</option>`)].join(''); return `<select class="siteSelect">${opts}</select>`; }
  function addRow(tbody,y,m,d,rowData){
    const tr=document.createElement('tr'); const dateStr=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const thirdCell = (ctx.mode==='worker') ? siteDropdownHtml()+`<input type="text" class="siteInput" placeholder="أو اكتب مكانًا">` : `<input type="text" class="noteInput" placeholder="ملاحظة">`;
    tr.innerHTML = `<td class="date">${dateStr}</td><td class="day">${weekdayName(new Date(y,m-1,d))}</td><td>${thirdCell}</td>
      <td><input type="number" min="0" step="1" class="count" placeholder="0" value="${ctx.defaultCount}" inputmode="numeric"></td>
      <td><input type="number" min="0" step="0.01" class="wage" placeholder="0" inputmode="decimal"></td>
      <td class="rowTotal">0</td><td><button class="add-row">+</button></td>`;
    tbody.appendChild(tr);
    const wage=tr.querySelector('.wage'), count=tr.querySelector('.count');
    // Autofill اليومية
    wage.value = normalizeDigits(defaultWageEl.value || '');
    [wage,count].forEach(el=>el && el.addEventListener('input', ()=>{ recalc(); saveStateDebounced(); }));
    tr.querySelector('.add-row').addEventListener('click', ()=>{ addRow(tbody,y,m,d); recalc(); saveStateDebounced(); });
    if(rowData){
      count.value = normalizeDigits(rowData.count ?? ctx.defaultCount);
      wage.value = normalizeDigits(rowData.wage ?? (defaultWageEl.value || ''));
      if(ctx.mode==='worker'){
        const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const list=loadSites();
        if(rowData.site && list.includes(rowData.site)) sel.value=rowData.site; else { sel.value=''; txt.value=rowData.site||''; }
      }
      if(ctx.mode==='site' && rowData.note) tr.querySelector('.noteInput').value=rowData.note;
      tr.querySelector('.rowTotal').textContent=(+rowData.total||0).toFixed(2);
    }
  }
  function buildTable(y,m){
    const days = new Date(y,m,0).getDate();
    const table = document.createElement('table'); table.className='table';
    const thirdHeader = (ctx.mode==='worker') ? 'مكان العمل' : 'ملاحظة';
    table.innerHTML = `<thead><tr><th>التاريخ</th><th>اليوم</th><th>${thirdHeader}</th><th>عدد العمال</th><th>اليومية (₪)</th><th>المجموع (₪)</th><th>+</th></tr></thead><tbody></tbody><tfoot><tr><td colspan="5">الإجمالي</td><td id="totalCell">0</td><td></td></tr></tfoot>`;
    const tbody = table.querySelector('tbody'); tableContainer.innerHTML=''; tableContainer.appendChild(table);
    for(let d=1; d<=days; d++){ const date=new Date(y,m-1,d); const dn=date.getDay(); if(dn===5||dn===6) continue; addRow(tbody,y,m,d); }
  }
  function checkDuplicates(){ const map=new Map(); let dup=false; $$('#tableContainer tbody tr').forEach(tr=>{ tr.classList.remove('dup'); const key=tr.querySelector('.date').textContent; if(map.has(key)){ tr.classList.add('dup'); dup=true; } else map.set(key,true); }); return dup; }
  function recalc(){
    let total=0, days=0, workers=0;
    $$('#tableContainer tbody tr').forEach(tr=>{
      const c=+normalizeDigits(tr.querySelector('.count').value||'0')||0;
      const w=+normalizeDigits(tr.querySelector('.wage').value||'0')||0;
      const t=c*w; tr.querySelector('.rowTotal').textContent=t.toFixed(2);
      total+=t; if(c>0) days+=1; workers+=c;
    });
    const totalCell=byId('totalCell'); if(totalCell) totalCell.textContent=total.toFixed(2);
    grandTotalEl.textContent = total ? `المجموع الكلي للشهر: ₪ ${total.toFixed(2)}` : '';
    extraSummaryEl.textContent = `عدد أيام الدوام: ${days} — مجموع عدد العمال: ${workers}`;
    checkDuplicates();
  }

  // Save/Load
  function collectRows(){
    const rows=[];
    $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
    });
    return rows;
  }
  function saveState(){
    if(!ctx.slug) return;
    const key=storageKey(ctx);
    const state={ ctx, month:+normalizeDigits(byId('month').value||'0')||null, year:+normalizeDigits(byId('year').value||'0')||null, defaultWage:+normalizeDigits(byId('defaultWage').value||'0')||0, rows: collectRows() };
    SafeStorage.setItem(key, JSON.stringify(state));
  }
  let saveTimer=null; const saveStateDebounced = ()=>{ clearTimeout(saveTimer); saveTimer=setTimeout(()=>saveState(),160); };
  ['visibilitychange','pagehide','beforeunload'].forEach(ev=>{ window.addEventListener(ev, ()=>{ try{ saveState(); }catch{} }); });

  function loadState(){
    if(!ctx.slug) return false;
    const key=storageKey(ctx); const raw=SafeStorage.getItem(key); if(!raw) return false;
    try{
      const s=JSON.parse(raw);
      if(s.month) byId('month').value=s.month; if(s.year) byId('year').value=s.year; if(s.defaultWage!==undefined) byId('defaultWage').value=s.defaultWage;
      if(s.month && s.year){
        buildTable(s.year,s.month);
        const tbody=$('#tableContainer tbody'); const byDate={};
        (s.rows||[]).forEach(r=>{ if(!byDate[r.date]) byDate[r.date]=[]; byDate[r.date].push(r); });
        Object.entries(byDate).forEach(([date,list])=>{
          const [yy,mm,dd]=date.split('-').map(Number);
          const have = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date).length;
          for(let i=have;i<list.length;i++) addRow(tbody,yy,mm,dd);
          const rowsForDate = Array.from(tbody.querySelectorAll('tr')).filter(tr=>tr.querySelector('.date').textContent===date);
          list.forEach((r,idx)=>{
            const tr=rowsForDate[idx];
            tr.querySelector('.count').value=normalizeDigits(r.count||0);
            tr.querySelector('.wage').value=normalizeDigits(r.wage||0);
            if(ctx.mode==='worker'){
              const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput'); const sites=loadSites();
              if(r.site && sites.includes(r.site)) sel.value=r.site; else { sel.value=''; txt.value=r.site||''; }
            }
            if(ctx.mode==='site') tr.querySelector('.noteInput').value=r.note||'';
            tr.querySelector('.rowTotal').textContent=(+r.total||0).toFixed(2);
          });
        });
        recalc();
      }
      return true;
    }catch{ return false; }
  }

  // نشر اليومية الجديدة على الخانات الفارغة/صفر
  function propagateDefaultWage(){
    const newW = normalizeDigits(defaultWageEl.value || '');
    $$('#tableContainer tbody tr').forEach(tr=>{
      const wageEl = tr.querySelector('.wage');
      const val = (wageEl.value || '').trim();
      if(val === '' || Number(normalizeDigits(val)) === 0){
        wageEl.value = newW;
      }
    });
    recalc(); saveStateDebounced();
  }
  ['input','change'].forEach(ev=>{
    defaultWageEl.addEventListener(ev, propagateDefaultWage);
    [monthEl, yearEl].forEach(el=> el && el.addEventListener(ev, ()=>{ recalc(); saveStateDebounced(); }));
  });

  // أزرار الجدول والتقارير
  const buildBtn = byId('buildBtn'); const reportBtn = byId('reportBtn');
  buildBtn.addEventListener('click', ()=>{
    if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; }
    const m = +normalizeDigits(byId('month').value), y = +normalizeDigits(byId('year').value);
    if(!m || !y){ alert('أدخل الشهر والسنة'); return; }
    buildTable(y,m); propagateDefaultWage(); recalc(); saveState();
  });
  reportBtn.addEventListener('click', ()=>{ recalc(); saveState(); toast('تم تحديث الملخص'); });

  function ts(){ const d=new Date(); const pad=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'_'+pad(d.getHours())+'-'+pad(d.getMinutes()); }
  function monthMatches(dateStr, m, y){ const d=new Date(dateStr+'T00:00:00'); return (d.getMonth()+1)===+m && d.getFullYear()===+y; }
  function printableHtml(titleMain, titleSub, headers, rows){
    const brand = window.__BRAND__ || '';
    function trRow(arr){ return '<tr>' + arr.map(td=>`<td style="border:1px solid #ddd;padding:6px;text-align:center">${td}</td>`).join('') + '</tr>'; }
    let table = '<table style="width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed;word-wrap:break-word">';
    table += '<thead><tr>' + headers.map(h=>`<th style="border:1px solid #ddd;padding:6px;background:#f3f3f3">${h}</th>`).join('') + '</tr></thead>';
    table += '<tbody>' + rows.map(r=>trRow(r)).join('') + '</tbody></table>';
    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head>
      <meta charset="UTF-8"><title>تقرير</title>
      <style>@page {{ size: A4; margin: 12mm; }} html, body {{ background:#fff; color:#000; font-size:14px; }} </style>
    </head><body>
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div style="font-weight:800;font-size:16px;color:#222">{brand}</div>
        <div style="color:#555">التاريخ: ${new Date().toISOString().slice(0,10)}</div>
      </div>
      <div style="margin-top:8px">
        <div style="font-size:20px;font-weight:800">${titleMain}</div>
        <div style="color:#444;margin-top:2px">${titleSub}</div>
      </div>
      ${table}
    </body></html>`;
    return html;
  }
  function openHtmlInNewTab(html){ const blob = new Blob([html], {type:'text/html'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.target='_blank'; a.rel='noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 30000); }
  function collectRowsForReport(){ const rows=[]; $$('#tableContainer tbody tr').forEach(tr=>{
      const sel=tr.querySelector('.siteSelect'); const txt=tr.querySelector('.siteInput');
      const site = sel ? (sel.value || txt.value || '') : '';
      rows.push({ date: tr.querySelector('.date').textContent, day: tr.querySelector('.day').textContent, site, note: tr.querySelector('.noteInput')?.value || '', count:+normalizeDigits(tr.querySelector('.count').value||'0')||0, wage:+normalizeDigits(tr.querySelector('.wage').value||'0')||0, total:+tr.querySelector('.rowTotal').textContent||0 });
  }); return rows; }
  function buildReportWorkerMonth(){
    const y=+normalizeDigits(byId('year').value||''); const m=+normalizeDigits(byId('month').value||'');
    const rows=collectRowsForReport().filter(r=>monthMatches(r.date, m, y));
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||''); const titleSub='حسب شهر: '+m+' / سنة: '+y; return printableHtml(titleMain, titleSub, headers, body);
  }
  function buildReportWorkerRange(){
    const df = byId('workerFrom').value || ''; const dt = byId('workerTo').value || '';
    if(!df && !dt){ return buildReportWorkerMonth(); }
    const from = df ? new Date(df+'T00:00:00') : null; const to   = dt ? new Date(dt+'T23:59:59') : null;
    const headers=['التاريخ','اليوم','مكان العمل','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const rowsAll = collectRowsForReport();
    const rows = rowsAll.filter(r=>{ const d = new Date(r.date+'T00:00:00'); return (!from || d>=from) && (!to || d<=to); });
    const body = rows.map(r=>[r.date,r.day,(r.site||''),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = rows.reduce((s,r)=>s+(+r.total||0),0);
    const days = rows.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = rows.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='العامل الرئيسي: ' + (ctx.name||''); const titleSub='نطاق تواريخ: ' + (df||'…') + ' → ' + (dt||'…'); return printableHtml(titleMain, titleSub, headers, body);
  }
  function buildReportSiteCurrentCtx(){
    const y=+normalizeDigits(byId('year').value||''); const m=+normalizeDigits(byId('month').value||'');
    const rows=collectRowsForReport().filter(r=>monthMatches(r.date, m, y));
    const siteName = ctx.mode==='site' ? (ctx.siteForSiteMode||ctx.name) : prompt('اكتب اسم مكان العمل للطباعة:'); if(!siteName) return null;
    const filtered = rows.filter(r => (r.site||'').trim()===siteName.trim());
    const headers=['التاريخ','اليوم','العامل الرئيسي / ملاحظة','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = filtered.map(r=>[r.date,r.day,(ctx.mode==='worker'?ctx.name:(r.note||'')),r.count,r.wage,(+r.total).toFixed(2)]);
    const total = filtered.reduce((s,r)=>s+(+r.total||0),0);
    const days = filtered.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
    const workers = filtered.reduce((s,r)=> s + (+r.count||0), 0);
    body.push(['','','الإجمالي','', '', total.toFixed(2)]);
    body.push(['','','عدد أيام الدوام', days, 'مجموع عدد العمال', workers]);
    const titleMain='مكان العمل: ' + siteName; const titleSub='حسب شهر/سنة — ' + (ctx.mode==='worker'?'العامل: '+ctx.name:'من جدول المكان'); return printableHtml(titleMain, titleSub, headers, body);
  }
  function getAllWorkersRowsForSite(siteName, m, y, fromDate, toDate){
    const workers = loadWorkers(); const collect = []; const prefixes = ['attendance_v7_4_0','attendance_v7_3_6','attendance_v7_3_5','attendance_v7_3_4','attendance_v7_3_3','attendance_v7_3_2','attendance_v7_3_1','attendance_v7_3'];
    workers.forEach(wName=>{
      const slug=slugify(wName); let raw=null;
      for(const p of prefixes){ const k = `${p}::worker::${slug}`; raw = SafeStorage.getItem(k); if(raw) break; }
      if(!raw) return;
      try{
        const s=JSON.parse(raw); const rows=(s.rows||[]);
        rows.forEach(r=>{
          if((r.site||'').trim()!==siteName.trim()) return;
          const d = new Date(r.date+'T00:00:00');
          if(fromDate || toDate){ if(!((!fromDate || d>=fromDate) && (!toDate || d<=toDate))) return; }
          else { if((d.getMonth()+1)!==+m || d.getFullYear()!==+y) return; }
          collect.push({ worker:wName, date:r.date, day:r.day, count:r.count, wage:r.wage, total:r.total });
        });
      }catch{}
    });
    return collect;
  }
  function buildReportSiteAllWorkers(){
    let m = +normalizeDigits(byId('month').value||''); let y = +normalizeDigits(byId('year').value||'');
    const from = (byId('dateFrom').value? new Date(byId('dateFrom').value+'T00:00:00') : null);
    const to =   (byId('dateTo').value?   new Date(byId('dateTo').value+'T23:59:59') : null);
    if(!(from||to)){ if(!m || !y){ const now=new Date(); m=now.getMonth()+1; y=now.getFullYear(); byId('month').value=m; byId('year').value=y; } }
    const siteName = byId('siteAllSelect').value || prompt('اختر/اكتب اسم مكان العمل:'); if(!siteName){ alert('اختر اسم المكان أولاً'); return null; }
    const allRows = getAllWorkersRowsForSite(siteName, m, y, from, to);
    const byWorker = {}; allRows.forEach(r=>{ (byWorker[r.worker]=byWorker[r.worker]||[]).push(r); });
    const headers=['التاريخ','اليوم','العامل الرئيسي','عدد العمال','اليومية (₪)','المجموع (₪)'];
    const body = []; let grandTotal=0, grandDays=0, grandWorkers=0;
    Object.keys(byWorker).sort().forEach(name=>{
      const list = byWorker[name];
      body.push(['—','—',`▼ ${name}`,'—','—','—']);
      list.forEach(r=>{ body.push([r.date,r.day,name,r.count,r.wage,(+r.total).toFixed(2)]); });
      const subTotal = list.reduce((s,r)=>s+(+r.total||0),0);
      const subDays = list.reduce((s,r)=> s + ((+r.count||0)>0?1:0), 0);
      const subWorkers = list.reduce((s,r)=> s + (+r.count||0), 0);
      grandTotal += subTotal; grandDays += subDays; grandWorkers += subWorkers;
      body.push(['','','إجمالي '+name,'', '', subTotal.toFixed(2)]);
    });
    body.push(['','','الإجمالي العام','', '', grandTotal.toFixed(2)]);
    body.push(['','','عدد أيام الدوام (عام)', grandDays, 'مجموع عدد العمال (عام)', grandWorkers]);
    const titleMain='مكان العمل: ' + siteName; const titleSub = (from||to) ? ('جميع العمال — نطاق التواريخ: ' + (byId('dateFrom').value||'…') + ' → ' + (byId('dateTo').value||'…')) : ('جميع العمال — الشهر: '+m+' / السنة: '+y); return printableHtml(titleMain, titleSub, headers, body);
  }

  // فتح التقارير
  byId('openPdfWorkerBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportWorkerMonth(); if(html) openHtmlInNewTab(html); });
  byId('openPdfWorkerRangeBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportWorkerRange(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteBtn').addEventListener('click', ()=>{ if(!ctx.slug){ alert('ادخل الاسم أولاً'); return; } const html = buildReportSiteCurrentCtx(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteAllBtn').addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });
  byId('openPdfSiteAllBtn2')?.addEventListener('click', ()=>{ const html = buildReportSiteAllWorkers(); if(html) openHtmlInNewTab(html); });

  // نسخ احتياطي
  function doSpaceBackup(ctx){
    const key = storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; }
    const raw = SafeStorage.getItem(key) || '{}';
    const blob=new Blob([raw],{type:'application/json;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download=`backup_space_${ctx.mode}_${ctx.slug}_${ts()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  byId('backupSpaceBtn').addEventListener('click', ()=>doSpaceBackup(ctx));
  function collectAllData(){ const snapshot = { meta: { app:'attendance', version:'7.4.0', exportedAt: new Date().toISOString() }, store: {} }; SafeStorage.keys().forEach(k=>{ if(k.startsWith('attendance_')) snapshot.store[k] = SafeStorage.getItem(k); }); return snapshot; }
  function doFullBackup(){ const data = JSON.stringify(collectAllData(), null, 2); const blob = new Blob([data], {type:'application/json;charset=utf-8;'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`backup_full_attendance_${ts()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); toast('تم تنزيل النسخة'); }
  byId('backupAllBtn').addEventListener('click', doFullBackup);
  byId('backupAllIcloudBtn').addEventListener('click', ()=>{ doFullBackup(); setTimeout(()=>alert('اختر Save to Files > iCloud Drive'), 200); });

  // استيراد
  const importInput = byId('importInput');
  importInput?.addEventListener('change', e=>{
    if(!e.target.files[0]) return;
    const reader=new FileReader(); reader.onload=()=>{ try{ const data=JSON.parse(reader.result); const key=storageKey(ctx); if(!key){ alert('ادخل الاسم أولاً'); return; } SafeStorage.setItem(key, JSON.stringify(data)); alert('تم الاستيراد لهذه المساحة.'); location.reload(); }catch{ alert('ملف غير صالح'); } };
    reader.readAsText(e.target.files[0],'utf-8');
  });
  const importAllInput = byId('importAllInput');
  importAllInput?.addEventListener('change', e=>{
    if(!e.target.files[0]) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        const dump = JSON.parse(reader.result);
        if(!dump || typeof dump !== 'object' || !dump.store){ alert('ملف غير صالح'); return; }
        const keys = Object.keys(dump.store);
        if(!keys.length){ alert('الملف لا يحتوي بيانات'); return; }
        if(!confirm('سيتم استبدال/إضافة مفاتيح في التخزين المحلي. متابعة؟')) return;
        keys.forEach(k => { try{ SafeStorage.setItem(k, dump.store[k]); }catch{} });
        alert('تم الاستيراد الشامل بنجاح. سيتم تحديث الصفحة.');
        location.reload();
      }catch{ alert('ملف JSON غير صالح'); }
    };
    reader.readAsText(e.target.files[0],'utf-8');
  });

  // بناء/تحميل تلقائي
  function buildOrLoad(){
    if(!ctx.slug) return;
    const had = loadState();
    if(!had){
      const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear();
      buildTable(now.getFullYear(), now.getMonth()+1); propagateDefaultWage(); recalc(); saveState();
    }
    setTimeout(()=>tableContainer.scrollIntoView({behavior:'smooth'}), 30);
  }
  function restoreLastContextIfAny(){
    const raw = SafeStorage.getItem(LAST_CTX_KEY);
    if(!raw) return false;
    try{
      const last = JSON.parse(raw);
      if(!last || !last.name || !last.mode) return false;
      const ok = setContext(last.mode, last.name, 0, '');
      if(!ok) return false;
      const had = loadState();
      if(!had){
        const now = new Date(); monthEl.value = now.getMonth()+1; yearEl.value = now.getFullYear();
        buildTable(now.getFullYear(), now.getMonth()+1); propagateDefaultWage(); recalc(); saveState();
      }
      return true;
    }catch{ return false; }
  }

  // تهيئة
  byId('yearNow').textContent = new Date().getFullYear();
  const now = new Date(); byId('month').value = now.getMonth()+1; byId('year').value = now.getFullYear();
  renderWorkersList(); renderSitesList(); refreshQuickSelects(); refreshDatalist();
  restoreLastContextIfAny();
})();