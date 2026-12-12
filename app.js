/* ================= CONFIG ================= */
// Paste your Apps Script Web App URL (ends with /exec)
const API_URL = 'https://script.google.com/macros/s/AKfycbz9jFQOjv81MZsW93pEQiGYg5uIiTUcvXCopri9Y1Z6KSeiDdzt0FyOys7T3TVuDC-RIQ/exec';
/* ========================================== */

let USER = sessionStorage.getItem('fee_user') || localStorage.getItem('fee_user') || '';
let ROLE = '';
let PASS = sessionStorage.getItem('fee_pass') || localStorage.getItem('fee_pass') || '';

const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const run = async (action, ...args) => {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight
      body: JSON.stringify({ action, args, username: USER, password: PASS })
    });
    const j = await res.json();
    if (!j.ok) {
      if (j.error === 'UNAUTHORIZED') logout();
      throw new Error(j.error === 'UNAUTHORIZED' ? 'Wrong username or password' : j.error);
    }
    return j.data;
  };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (v || ''); };
  const ageOf = v => {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return '';
    const b = new Date(+m[1], +m[2] - 1, +m[3]), n = new Date();
    let a = n.getFullYear() - b.getFullYear();
    if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a >= 0 ? a : '';
  };
  const dobText = v => v ? fmtDate(v) + (ageOf(v) !== '' ? ' (' + ageOf(v) + ' yrs)' : '') : '-';
  const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');

  let STATE = { students: [], settings: {}, payments: [], selected: null };

  /* ---------- UI helpers ---------- */
  function toast(msg, isErr) {
    const t = $('#toast');
    t.textContent = msg; t.className = isErr ? 'err' : ''; t.style.display = 'block';
    setTimeout(() => (t.style.display = 'none'), 3000);
  }
  const fail = e => toast((e && e.message) || String(e), true);

  $$('nav button').forEach(b => b.onclick = () => {
    $$('nav button').forEach(x => x.classList.toggle('active', x === b));
    $$('.tab').forEach(t => t.classList.toggle('active', t.id === b.dataset.tab));
    if (b.dataset.tab === 'payments') loadPayments();
  });

  /* ---------- Load data ---------- */
  async function load() {
    try {
      const d = await run('getInitData');
      STATE.students = d.students; STATE.settings = d.settings; STATE.classes = d.classes || [];
      applyBranding(d.settings);
      $('#stStudents').textContent = d.stats.students;
      $('#stToday').textContent = money(d.stats.todayCollected);
      $('#stTotal').textContent = money(d.stats.totalCollected);
      $('#stDue').textContent = money(d.stats.totalDue);
      renderStudents(); renderSelect(); renderClasses(); renderAdmissions();
    } catch (e) { fail(e); }
  }

  /* ---------- Students ---------- */
  function renderStudents() {
    const q = $('#studentSearch').value.toLowerCase();
    $('#studentTable tbody').innerHTML = STATE.students
      .filter(s => [s.StudentID, s.Name, s.Class].join(' ').toLowerCase().includes(q))
      .map(s => {
        const due = Number(s.AnnualFee) - Number(s.Paid);
        return `<tr>
          <td>${esc(s.StudentID)}</td><td>${esc(s.Name)}</td>
          <td>${esc(dobText(s.DOB))}</td><td>${esc(s.Gender) || '-'}</td>
          <td>${esc(s.Class)} ${esc(s.Section)}</td><td>${esc(s.Parent)}</td><td>${esc(s.Phone)}</td>
          <td>${money(s.AnnualFee)}</td><td>${money(s.Paid)}</td>
          <td style="color:${due > 0 ? '#d93025' : '#137333'}">${money(due)}</td>
          <td><span class="badge ${s.Status === 'Inactive' ? 'off' : ''}">${esc(s.Status)}</span></td>
        </tr>`;
      }).join('');
  }
  $('#studentSearch').oninput = renderStudents;


  /* ---------- Admission ---------- */
  let LAST_RECEIPT = null;

  function renderClasses() {
    const cur = $('#admClass').value, f = $('#admFilter').value;
    $('#admClass').innerHTML = '<option value="">Select class *</option>' + STATE.classes.map(c =>
      `<option value="${esc(c.Class)}">Class ${esc(c.Class)}${c.Available === 0 ? ' (full)' : ''}</option>`).join('');
    $('#admFilter').innerHTML = '<option value="">All classes</option>' + STATE.classes.map(c =>
      `<option value="${esc(c.Class)}">Class ${esc(c.Class)}</option>`).join('');
    $('#admClass').value = cur; $('#admFilter').value = f;
    $('#classTable tbody').innerHTML = STATE.classes.map(c => `<tr onclick="editClass('${esc(c.Class)}')">
      <td>${esc(c.Class)}</td><td>${money(c.AnnualFee)}</td><td>${money(c.AdmissionFee)}</td>
      <td>${c.Seats || '-'}</td><td>${c.Admitted}</td><td>${c.Available === null ? '-' : c.Available}</td></tr>`).join('');
  }

  function renderAdmissions() {
    const c = $('#admFilter').value;
    $('#admTable tbody').innerHTML = STATE.students
      .filter(s => !c || String(s.Class) === c)
      .sort((a, b) => String(b.AdmissionDate || '').localeCompare(String(a.AdmissionDate || '')) || b.StudentID.localeCompare(a.StudentID))
      .slice(0, 100)
      .map(s => `<tr><td>${esc(s.StudentID)}</td><td>${esc(s.Name)}</td><td>${esc(dobText(s.DOB))}</td><td>${esc(s.Class)} ${esc(s.Section)}</td>
        <td>${esc(s.RollNo)}</td><td>${esc(s.Parent)}</td><td>${esc(s.Phone)}</td><td>${esc(fmtDate(s.AdmissionDate))}</td></tr>`).join('');
  }
  $('#admFilter').onchange = renderAdmissions;

  function editClass(name) {
    const c = STATE.classes.find(x => x.Class === name);
    if (!c || ROLE !== 'admin') return;
    const f = $('#classForm');
    f.Class.value = c.Class; f.AnnualFee.value = c.AnnualFee; f.AdmissionFee.value = c.AdmissionFee; f.Seats.value = c.Seats;
    f.scrollIntoView({ behavior: 'smooth' });
  }

  $('#classForm').onsubmit = async e => {
    e.preventDefault();
    try {
      await run('saveClass', Object.fromEntries(new FormData(e.target)));
      e.target.reset(); toast('Class saved'); load();
    } catch (err) { fail(err); }
  };

  $('#admClass').onchange = () => {
    const c = STATE.classes.find(x => x.Class === $('#admClass').value), box = $('#admInfo');
    if (!c) { box.classList.add('hidden'); return; }
    $('#admPay').value = c.AdmissionFee;
    box.innerHTML = `<b>Class ${esc(c.Class)}</b> &mdash; Annual fee: ${money(c.AnnualFee)} | Admission fee: ${money(c.AdmissionFee)} |
      Total: <b>${money(c.AnnualFee + c.AdmissionFee)}</b><br>Seats: ${c.Seats ? c.Available + ' available of ' + c.Seats : 'unlimited'}`;
    box.classList.remove('hidden');
  };

  $('#admForm').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      const r = await run('newAdmission', data);
      e.target.reset(); $('#admInfo').classList.add('hidden');
      toast('Admission done: ' + r.StudentID); showAdmissionSlip(r); load();
    } catch (err) { fail(err); }
  };

  function showAdmissionSlip(r) {
    const s = STATE.settings, bal = r.payment ? Math.max(r.payment.due, 0) : r.Total;
    $('#slip').innerHTML = `<div class="slip-copy">
      <div class="sl-top">
        <div class="sl-brand">${logoHtml(s)}
          <div><h3>${esc(s.SchoolName || 'School Name')}</h3><p>${esc(s.Address || '')}${s.Phone ? ' &bull; ' + esc(s.Phone) : ''}</p></div></div>
        <div class="sl-meta"><div class="sl-title">ADMISSION SLIP</div>
          <div>Admission No: <b>${esc(r.StudentID)}</b></div><div>Date: <b>${esc(r.AdmissionDate)}</b></div></div>
      </div>
      <div class="sl-info">
        <div><small>Student</small><b>${esc(r.Name)}</b></div>
        <div><small>Class / Section</small><b>${esc(r.Class)} ${esc(r.Section)}</b></div>
        <div><small>Roll No</small><b>${esc(r.RollNo)}</b></div>
        <div><small>Date of Birth</small><b>${esc(dobText(r.DOB))}</b></div>
        <div><small>Gender</small><b>${esc(r.Gender) || '-'}</b></div>
        <div><small>Parent / Guardian</small><b>${esc(r.Parent)}</b></div>
        <div><small>Phone</small><b>${esc(r.Phone)}</b></div>
      </div>
      <div class="sl-bottom">
        <div class="sl-words"><b>Admission confirmed.</b><br>Please keep this slip for reference.${r.payment ? '<i>Admission fee receipt: ' + esc(r.payment.receipt.ReceiptNo) + '</i>' : ''}</div>
        <div class="sl-sum">
          <div><span>Annual Fee</span><span>${money(r.AnnualFee)}</span></div>
          <div><span>Admission Fee</span><span>${money(r.AdmissionFee)}</span></div>
          ${r.Discount ? `<div><span>Discount</span><span>- ${money(r.Discount)}</span></div>` : ''}
          <div class="hl"><span>Total Payable</span><span>${money(r.Total)}</span></div>
          <div class="bal"><span>Balance Due</span><span>${money(bal)}</span></div>
        </div>
      </div>
      <div class="sl-foot"><span class="sig">Parent / Guardian</span><span class="sig">Authorised Signature</span></div>
    </div>`;
    LAST_RECEIPT = r.payment;
    $('#rcptBtn').classList.toggle('hidden', !r.payment);
    $('#modal').classList.remove('hidden');
  }
  $('#rcptBtn').onclick = () => LAST_RECEIPT && showSlip(LAST_RECEIPT);

  /* ---------- Collect fee ---------- */
  function renderSelect() {
    const q = $('#collectSearch').value.toLowerCase();
    $('#studentSelect').innerHTML = STATE.students
      .filter(s => s.Status !== 'Inactive' && [s.StudentID, s.Name, s.Class].join(' ').toLowerCase().includes(q))
      .map(s => `<option value="${esc(s.StudentID)}">${esc(s.StudentID)} - ${esc(s.Name)} (${esc(s.Class)} ${esc(s.Section)})</option>`).join('');
  }
  $('#collectSearch').oninput = renderSelect;

  $('#studentSelect').onchange = async e => {
    const id = e.target.value; if (!id) return;
    try {
      const s = await run('getStudentSummary', id);
      STATE.selected = s.student; PAY_HISTORY = s.payments || [];
      $('#summaryBox').innerHTML = `<b>${esc(s.student.Name)}</b> - Class ${esc(s.student.Class)} ${esc(s.student.Section)}<br>
        DOB: ${esc(dobText(s.student.DOB))}${s.student.Gender ? ' | ' + esc(s.student.Gender) : ''}<br>
        Annual: ${money(s.student.AnnualFee)} | Paid: ${money(s.paid)} |
        <span class="due">Due: ${money(s.due)}</span>`;
      $('#summaryBox').classList.remove('hidden');
      $('#payForm').classList.remove('hidden');
      updateFeeTypeUI();
    } catch (err) { fail(err); }
  };

  $('#payForm').onsubmit = async e => {
    e.preventDefault();
    if (!STATE.selected) return toast('Select a student first', true);
    const data = Object.fromEntries(new FormData(e.target));
    data.StudentID = STATE.selected.StudentID;
    if (isMonthly()) {
      data.Months = selectedMonths();
      if (!data.Months.length) return toast('Select at least one month', true);
    }
    try {
      const res = await run('addPayment', data);
      e.target.reset(); toast('Payment saved ' + res.receipt.ReceiptNo);
      showSlip(res); load();
      $('#studentSelect').dispatchEvent(new Event('change'));
    } catch (err) { fail(err); }
  };

  /* ---------- Month-wise fee collection (select one or many months) ---------- */
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHLY_TYPES = ['Tuition', 'Transport'];
  const monthLabel = k => MON[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
  let PAY_HISTORY = [];

  function sessionMonths(startYear) {            // April ... March
    return Array.from({ length: 12 }, (_, i) => {
      const m = (3 + i) % 12, y = startYear + (3 + i >= 12 ? 1 : 0);
      return y + '-' + String(m + 1).padStart(2, '0');
    });
  }
  function initSession() {
    const now = new Date(), start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    $('#sessionYear').innerHTML = [start - 1, start, start + 1].map(y =>
      `<option value="${y}" ${y === start ? 'selected' : ''}>Session ${y}-${String(y + 1).slice(2)}</option>`).join('');
  }
  const isMonthly = () => MONTHLY_TYPES.includes($('#feeType').value);
  const selectedMonths = () => $$('#monthGrid input:checked').map(i => i.value);

  function paidSet() {                             // months already paid for this student + fee type
    const set = new Set(), ft = $('#feeType').value;
    PAY_HISTORY.filter(p => p.FeeType === ft).forEach(p =>
      String(p.Months || '').split(',').forEach(m => { if (m.trim()) set.add(m.trim().slice(0, 7)); }));
    return set;
  }
  function renderMonths() {
    const paid = paidSet();
    $('#monthGrid').innerHTML = sessionMonths(+$('#sessionYear').value).map(k => paid.has(k)
      ? `<label class="mchip paid"><input type="checkbox" value="${k}" disabled> ${monthLabel(k)} &#10003; Paid</label>`
      : `<label class="mchip"><input type="checkbox" value="${k}"> ${monthLabel(k)}</label>`).join('');
    updateMonths();
  }
  function updateMonths() {
    const sel = selectedMonths();
    $$('#monthGrid .mchip').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    $('#monthBtnText').textContent = sel.length ? sel.map(monthLabel).join(', ') + ' (' + sel.length + ')' : 'Select month(s)';
    if (!isMonthly()) return;
    const pm = Number($('#perMonth').value);
    $('#payAmount').value = (pm > 0 && sel.length) ? Math.round(pm * sel.length * 100) / 100 : '';
  }
  function updateFeeTypeUI() {
    const m = isMonthly();
    $$('.monthly-only').forEach(el => el.classList.toggle('hidden', !m));
    $('#periodText').classList.toggle('hidden', m);
    $('#monthPanel').classList.add('hidden');
    $('#perMonth').value = ''; $('#payAmount').value = '';
    if (m && $('#feeType').value === 'Tuition' && STATE.selected) {      // default = class annual fee / 12
      const c = STATE.classes.find(x => x.Class === String(STATE.selected.Class));
      if (c && c.AnnualFee) $('#perMonth').value = Math.round(c.AnnualFee / 12);
    }
    if (m) renderMonths();
  }
  $('#feeType').onchange = updateFeeTypeUI;
  $('#sessionYear').onchange = renderMonths;
  $('#perMonth').oninput = updateMonths;
  $('#monthBtn').onclick = () => $('#monthPanel').classList.toggle('hidden');
  $('#monthGrid').onchange = updateMonths;
  $('#mAll').onclick = () => { $$('#monthGrid input:not(:disabled)').forEach(i => { i.checked = true; }); updateMonths(); };
  $('#mNone').onclick = () => { $$('#monthGrid input').forEach(i => { i.checked = false; }); updateMonths(); };
  $('#mDone').onclick = () => $('#monthPanel').classList.add('hidden');
  initSession();

  /* ---------- Payments ---------- */
  async function loadPayments() {
    try { STATE.payments = await run('getPayments'); renderPayments(); } catch (e) { fail(e); }
  }
  function renderPayments() {
    const q = $('#paymentSearch').value.toLowerCase();
    $('#paymentTable tbody').innerHTML = STATE.payments
      .filter(p => Object.values(p).join(' ').toLowerCase().includes(q))
      .map(p => `<tr>
        <td>${esc(p.ReceiptNo)}</td><td>${esc(p.Date)}</td><td>${esc(p.Name)}</td>
        <td>${esc(p.Class)}</td><td>${esc(p.FeeType)}</td><td class="wrap">${esc(p.Period)}</td>
        <td>${money(p.Amount)}</td><td>${esc(p.Mode)}</td>
        <td><button onclick="reprint('${esc(p.ReceiptNo)}')">Print</button></td></tr>`).join('');
  }
  $('#paymentSearch').oninput = renderPayments;

  async function reprint(no) {
    try { showSlip(await run('getReceipt', no)); } catch (e) { fail(e); }
  }

  /* ---------- Fee slip ---------- */
  function amountInWords(n) {
    n = Math.round(Number(n));
    if (!n) return 'Zero';
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
      'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
    const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred ' : '') + two(x % 100);
    let out = '';
    const cr = Math.floor(n / 10000000); n %= 10000000;
    const lk = Math.floor(n / 100000); n %= 100000;
    const th = Math.floor(n / 1000); n %= 1000;
    if (cr) out += three(cr) + ' Crore ';
    if (lk) out += two(lk) + ' Lakh ';
    if (th) out += two(th) + ' Thousand ';
    if (n) out += three(n);
    return out.trim();
  }

  function slipCopy(r, tag, s) {
    const x = r.receipt, full = r.due <= 0;
    const nMonths = String(x.Months || '').split(',').filter(Boolean).length;
    return `<div class="slip-copy">
      <div class="sl-top">
        <div class="sl-brand">
          ${logoHtml(s)}
          <div><h3>${esc(s.SchoolName || 'School Name')}</h3><p>${esc(s.Address || '')}${s.Phone ? ' &bull; ' + esc(s.Phone) : ''}</p></div>
        </div>
        <div class="sl-meta">
          <div class="sl-title">FEE RECEIPT</div>
          <div>Receipt No: <b>${esc(x.ReceiptNo)}</b></div>
          <div>Date: <b>${esc(x.Date)}</b></div>
          <span class="sl-tag">${tag}</span>
        </div>
      </div>
      <div class="sl-info">
        <div><small>Student</small><b>${esc(x.Name)}</b></div>
        <div><small>Student ID</small><b>${esc(x.StudentID)}</b></div>
        <div><small>Class / Section</small><b>${esc(x.Class)} ${esc(x.Section)}</b></div>
        <div><small>Parent / Guardian</small><b>${esc(x.Parent) || '-'}</b></div>
        <div><small>Roll No</small><b>${esc(x.RollNo) || '-'}</b></div>
        <div><small>Payment Mode</small><b>${esc(x.Mode)}</b></div>
      </div>
      <table class="sl-table">
        <tr><th style="width:36px">#</th><th>Description</th><th>Period</th><th class="r">Amount</th></tr>
        <tr><td>1</td><td>${esc(x.FeeType)} Fee${nMonths > 1 ? ' (' + nMonths + ' months)' : ''}</td><td>${esc(x.Period) || '-'}</td><td class="r">${money(x.Amount)}</td></tr>
      </table>
      <div class="sl-bottom">
        <div class="sl-words">
          <b>Amount in words:</b><br>${amountInWords(x.Amount)} Rupees Only
          ${x.Remarks ? `<i>Remarks: ${esc(x.Remarks)}</i>` : ''}
        </div>
        <div class="sl-sum">
          <div><span>Annual Fee</span><span>${money(r.annual)}</span></div>
          <div><span>Total Paid (to date)</span><span>${money(r.paid)}</span></div>
          <div class="hl"><span>This Payment</span><span>${money(x.Amount)}</span></div>
          <div class="bal"><span>Balance Due</span><span>${money(Math.max(r.due, 0))}</span></div>
        </div>
      </div>
      <div class="stamp ${full ? 'ok' : 'part'}">${full ? 'PAID IN FULL' : 'PART PAYMENT'}</div>
      <div class="sl-foot">
        <span>Received by: <b>${esc(x.ReceivedBy) || '-'}</b></span>
        <span class="sig">Authorised Signature</span>
      </div>
      <div class="sl-note">Computer generated receipt. Fees once paid are non-refundable.</div>
    </div>`;
  }

  function showSlip(r) {
    $('#rcptBtn').classList.add('hidden');
    $('#slip').innerHTML = slipCopy(r, 'OFFICE COPY', STATE.settings) + '<div class="cut"><span>cut here</span></div>' + slipCopy(r, 'STUDENT COPY', STATE.settings);
    $('#modal').classList.remove('hidden');
  }
  $('#printBtn').onclick = () => window.print();
  $('#closeBtn').onclick = () => $('#modal').classList.add('hidden');

  /* ---------- Background: pen writing animation ---------- */
  const WRITE_LINES = ['Learn \u2022 Grow \u2022 Succeed', 'Every day is a new lesson', 'Knowledge is power', 'Education opens doors'];
  let SCHOOL_LINE = '', writeIdx = 0;
  function runWriter() {
    const w = $('#writer'), ink = $('#writer .ink'); if (!w) return;
    const lines = SCHOOL_LINE ? [SCHOOL_LINE].concat(WRITE_LINES) : WRITE_LINES;
    ink.textContent = lines[writeIdx++ % lines.length];
    w.style.fontSize = '';                       // auto-fit long lines (e.g. long school names)
    const loginSide = !$('#login').classList.contains('hidden') && window.innerWidth >= 900;
    const maxW = window.innerWidth * (loginSide ? 0.5 : 0.92);
    if (ink.offsetWidth > maxW) w.style.fontSize = parseFloat(getComputedStyle(w).fontSize) * maxW / ink.offsetWidth + 'px';
    const dur = Math.max(2.6, ink.textContent.length * 0.2);
    w.style.setProperty('--dur', dur + 's');
    w.classList.remove('run', 'out'); void w.offsetWidth; w.classList.add('run');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { w.classList.add('static'); return; }
    setTimeout(() => w.classList.add('out'), (dur + 1.8) * 1000);
    setTimeout(runWriter, (dur + 2.5) * 1000);
  }

  /* ---------- Branding (name, logo, color come from the Settings sheet) ---------- */
  function applyBranding(b) {
    if (!b) return;
    const name = b.SchoolName || 'School Fee Manager';
    if (/^#[0-9a-fA-F]{6}$/.test(b.ThemeColor || '')) document.documentElement.style.setProperty('--brand', b.ThemeColor);
    document.title = name + ' - Fee Manager';
    $('#loginTitle').textContent = name;
    $('#schoolName').textContent = name;
    $('#heroTitle').textContent = 'Welcome to ' + name;
    SCHOOL_LINE = 'Welcome to ' + name;
    ['#hdrLogo', '#loginLogo'].forEach(sel => {
      const img = $(sel);
      if (b.LogoURL) { img.src = b.LogoURL; img.classList.remove('hidden'); } else img.classList.add('hidden');
    });
  }
  function logoHtml(s) {
    return s.LogoURL ? `<img class="sl-logo-img" src="${esc(s.LogoURL)}" alt="">`
      : `<div class="sl-logo">${esc((s.SchoolName || 'S').charAt(0))}</div>`;
  }
  // Show name/logo on the login screen before sign-in (public branding endpoint)
  fetch(API_URL).then(r => r.json()).then(j => j.ok && applyBranding(j.data)).catch(() => {});

  /* ---------- Login ---------- */
  function applyRole(u) {
    ROLE = u.role;
    document.body.classList.toggle('readonly', u.role === 'viewer');
    document.body.classList.toggle('not-admin', u.role !== 'admin');
    $('#whoami').textContent = u.username + ' (' + u.role + ')';
  }
  function logout() {
    ['fee_user', 'fee_pass'].forEach(k => { sessionStorage.removeItem(k); localStorage.removeItem(k); });
    USER = PASS = ''; $('#login').classList.remove('hidden');
  }
  $('#logoutBtn').onclick = logout;
  async function enter() {
    applyRole(await run('login'));
    $('#login').classList.add('hidden'); load();
  }
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    USER = $('#loginUser').value.trim().toLowerCase(); PASS = $('#loginPass').value;
    $('#loginErr').textContent = 'Checking...';
    try {
      await enter();
      const store = $('#remember').checked ? localStorage : sessionStorage;
      store.setItem('fee_user', USER); store.setItem('fee_pass', PASS);
      $('#loginErr').textContent = ''; $('#loginPass').value = '';
    } catch (err) { $('#loginErr').textContent = err.message; USER = PASS = ''; }
  };
  if (USER && PASS) enter().catch(() => {});
  runWriter();
