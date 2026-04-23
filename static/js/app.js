
/* BloodAlert — app.js */

// ── Global state ─────────────────────────────────────────────────────────────
let currentUser = null;
let authToken = null;
let activeSection = null;
let notifPollTimer = null;
let selectedLoginRole = 'doctor';
let selectedRegRole = 'doctor';
let selectedBG = null;
let selectedUrgency = null;

// ── Helpers ───────────────────────────────────────────────────────────────────
function el(id) { return document.getElementById(id); }
function show(id) { el(id).classList.remove('hidden'); }
function hide(id) { el(id).classList.add('hidden'); }

function timeAgo(ds) {
  if (!ds) return '';
  const diff = Math.floor((Date.now() - new Date(ds.replace(' ', 'T') + 'Z')) / 1000);
  if (diff < 60) return diff + ' seconds ago';
  if (diff < 3600) return Math.floor(diff / 60) + ' minutes ago';
  if (diff < 86400) return Math.floor(diff / 3600) + ' hours ago';
  return Math.floor(diff / 86400) + ' days ago';
}

function urgencyBadge(u) {
  const cls = u === 'Critical' ? 'badge-critical' : u === 'Urgent' ? 'badge-urgent' : 'badge-routine';
  return '<span class="badge ' + cls + '">' + (u || 'Routine') + '</span>';
}

// ── API fetch wrapper ─────────────────────────────────────────────────────────
async function apiFetch(url, options) {
  options = options || {};
  options.headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
  if (authToken) options.headers['Authorization'] = 'Bearer ' + authToken;
  const res = await fetch(url, options);
  if (res.status === 401) { logout(); return null; }
  return res.json();
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', function () {
  const t = localStorage.getItem('ba_token');
  const u = localStorage.getItem('ba_user');
  if (t && u) {
    authToken = t;
    currentUser = JSON.parse(u);
    loadApp();
  } else {
    show('auth-page');
    hide('app-page');
  }
});

// ── Auth tabs ─────────────────────────────────────────────────────────────────
function switchAuthTab(tab) {
  if (tab === 'signin') {
    show('signin-form'); hide('register-form');
    el('tab-signin').classList.add('active');
    el('tab-register').classList.remove('active');
  } else {
    hide('signin-form'); show('register-form');
    el('tab-register').classList.add('active');
    el('tab-signin').classList.remove('active');
  }
}

function selectRole(elem, role) {
  selectedLoginRole = role;
  el('login-role-cards').querySelectorAll('.role-card').forEach(function (c) { c.classList.remove('active'); });
  elem.classList.add('active');
}

function selectRegRole(role) {
  selectedRegRole = role;
  el('reg-role-cards').querySelectorAll('.role-card').forEach(function (c) {
    c.classList.toggle('active', c.textContent.trim().toLowerCase().startsWith(role));
  });
  if (role === 'donor') { show('donor-fields'); } else { hide('donor-fields'); }
}

// ── Login ─────────────────────────────────────────────────────────────────────
async function doLogin() {
  const email = el('login-email').value.trim();
  const password = el('login-password').value;
  const errBox = el('login-error');
  errBox.classList.add('hidden');
  if (!email || !password) {
    errBox.textContent = 'Please enter email and password.';
    errBox.classList.remove('hidden'); return;
  }
  const data = await apiFetch('/api/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (!data) return;
  if (data.error) { errBox.textContent = data.error; errBox.classList.remove('hidden'); return; }
  authToken = data.token;
  currentUser = data.user;
  localStorage.setItem('ba_token', authToken);
  localStorage.setItem('ba_user', JSON.stringify(currentUser));
  loadApp();
}

// ── Register ──────────────────────────────────────────────────────────────────
async function doRegister() {
  const errBox = el('reg-error');
  const sucBox = el('reg-success');
  errBox.classList.add('hidden'); sucBox.classList.add('hidden');
  const body = {
    name: el('reg-name').value.trim(),
    email: el('reg-email').value.trim(),
    password: el('reg-password').value,
    role: selectedRegRole,
    phone: el('reg-phone').value.trim(),
    address: el('reg-address').value.trim()
  };
  if (selectedRegRole === 'donor') {
    body.blood_group = el('reg-blood').value;
    body.age = parseInt(el('reg-age').value) || null;
  }
  if (!body.name || !body.email || !body.password) {
    errBox.textContent = 'Name, email and password are required.';
    errBox.classList.remove('hidden'); return;
  }
  const data = await apiFetch('/api/register', { method: 'POST', body: JSON.stringify(body) });
  if (!data) return;
  if (data.error) { errBox.textContent = data.error; errBox.classList.remove('hidden'); return; }
  sucBox.textContent = 'Account created! Please sign in.';
  sucBox.classList.remove('hidden');
  setTimeout(function () { switchAuthTab('signin'); }, 1500);
}

// ── Logout ────────────────────────────────────────────────────────────────────
function logout() {
  clearInterval(notifPollTimer);
  authToken = null; currentUser = null;
  localStorage.removeItem('ba_token'); localStorage.removeItem('ba_user');
  hide('app-page'); show('auth-page');
  el('main-content').innerHTML = '';
}

// ── Load app ──────────────────────────────────────────────────────────────────
function loadApp() {
  hide('auth-page'); show('app-page');
  el('user-chip').textContent = currentUser.name;
  buildNav();
  navigateTo('dashboard');
  loadNotifications();
  notifPollTimer = setInterval(loadNotifications, 30000);
}

function buildNav() {
  const tabs = currentUser.role === 'doctor'
    ? [['dashboard','Dashboard'],['send-request','Send Request'],['donors','Donors'],['my-requests','My Requests'],['patient-records','Patient Records']]
    : [['dashboard','Dashboard'],['blood-requests','Blood Requests']];
  el('app-nav').innerHTML = tabs.map(function (t) {
    return '<button class="nav-btn" id="nav-' + t[0] + '" onclick="navigateTo(\'' + t[0] + '\')">' + t[1] + '</button>';
  }).join('');
}

function navigateTo(section) {
  activeSection = section;
  document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.remove('active'); });
  const btn = el('nav-' + section);
  if (btn) btn.classList.add('active');
  const map = {
    'dashboard': function () { currentUser.role === 'doctor' ? renderDoctorDashboard() : renderDonorDashboard(); },
    'send-request': renderSendRequest,
    'donors': renderDonors,
    'my-requests': renderMyRequests,
    'patient-records': renderPatientRecords,
    'blood-requests': renderDonorRequests
  };
  if (map[section]) map[section]();
}

// ── Modal ─────────────────────────────────────────────────────────────────────
function openModal(html) {
  el('modal-body').innerHTML = html;
  show('modal-overlay');
}
function closeModal() {
  hide('modal-overlay');
  el('modal-body').innerHTML = '';
}

// ═════════════════════════════════════════════════════════════════════════════
// DOCTOR FEATURES
// ═════════════════════════════════════════════════════════════════════════════

async function renderDoctorDashboard() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  const s = await apiFetch('/api/stats');
  if (!s) return;
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Dashboard</h2></div>' +
    '<div class="stats-grid">' +
      '<div class="stat-card"><div class="stat-num">' + s.total_requests + '</div><div class="stat-label">Total Requests</div></div>' +
      '<div class="stat-card teal"><div class="stat-num">' + s.active_requests + '</div><div class="stat-label">Active Requests</div></div>' +
      '<div class="stat-card blue"><div class="stat-num">' + s.accepted + '</div><div class="stat-label">Accepted Responses</div></div>' +
      '<div class="stat-card amber"><div class="stat-num">' + s.total_donors + '</div><div class="stat-label">Total Donors</div></div>' +
    '</div>' +
    '<div class="card"><p style="color:#757575;font-size:.9rem">Welcome back, <strong>' + currentUser.name + '</strong>. Use <em>Send Request</em> to alert nearby donors in an emergency.</p></div>';
}

async function renderSendRequest() {
  selectedBG = null; selectedUrgency = null;
  const bgs = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Send Blood Request</h2></div>' +
    '<div class="card" style="max-width:640px">' +
      '<div class="form-group"><label>Patient Name</label><input id="req-patient" type="text" placeholder="Patient full name"/></div>' +
      '<div class="form-group"><label>Blood Group</label><div class="bg-pills">' +
        bgs.map(function (b) { return '<button class="bg-pill" onclick="pickBG(this,\'' + b + '\')">' + b + '</button>'; }).join('') +
      '</div></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-group"><label>Units Needed</label><input id="req-units" type="number" min="1" value="1"/></div>' +
        '<div class="form-group"><label>Urgency</label><div class="urgency-btns">' +
          '<button class="urgency-btn" onclick="pickUrgency(this,\'Critical\')">Critical</button>' +
          '<button class="urgency-btn" onclick="pickUrgency(this,\'Urgent\')">Urgent</button>' +
          '<button class="urgency-btn" onclick="pickUrgency(this,\'Routine\')">Routine</button>' +
        '</div></div>' +
      '</div>' +
      '<div class="form-group"><label>Hospital Name</label><input id="req-hosp-name" type="text" placeholder="Hospital name"/></div>' +
      '<div class="form-group"><label>Hospital Address</label><input id="req-hosp-addr" type="text" placeholder="Hospital address"/></div>' +
      '<div class="form-grid-2">' +
        '<div class="form-group"><label>Hospital Lat</label><input id="req-lat" type="number" step="any" value="17.4399"/></div>' +
        '<div class="form-group"><label>Hospital Lng</label><input id="req-lng" type="number" step="any" value="78.4983"/></div>' +
      '</div>' +
      '<div class="toggle-row">' +
        '<label class="toggle-item"><input type="checkbox" id="req-sms" checked> Notify via SMS</label>' +
        '<label class="toggle-item"><input type="checkbox" id="req-email" checked> Notify via Email</label>' +
      '</div>' +
      '<div id="req-msg" class="form-success hidden"></div>' +
      '<div id="req-err" class="form-error hidden"></div>' +
      '<button class="btn-primary" onclick="submitBloodRequest()">Send Alert to Donors</button>' +
    '</div>';
}

function pickBG(btn, bg) {
  selectedBG = bg;
  document.querySelectorAll('.bg-pill').forEach(function (b) { b.classList.remove('selected'); });
  btn.classList.add('selected');
}

function pickUrgency(btn, u) {
  selectedUrgency = u;
  document.querySelectorAll('.urgency-btn').forEach(function (b) { b.className = 'urgency-btn'; });
  btn.classList.add('active-' + u.toLowerCase());
}

async function submitBloodRequest() {
  const msgBox = el('req-msg'); const errBox = el('req-err');
  msgBox.classList.add('hidden'); errBox.classList.add('hidden');
  if (!selectedBG) { errBox.textContent = 'Please select a blood group.'; errBox.classList.remove('hidden'); return; }
  if (!selectedUrgency) { errBox.textContent = 'Please select urgency.'; errBox.classList.remove('hidden'); return; }
  const body = {
    patient_name: el('req-patient').value.trim(),
    blood_group: selectedBG,
    units: parseInt(el('req-units').value) || 1,
    urgency: selectedUrgency,
    hospital_name: el('req-hosp-name').value.trim(),
    hospital_address: el('req-hosp-addr').value.trim(),
    hospital_lat: parseFloat(el('req-lat').value),
    hospital_lng: parseFloat(el('req-lng').value),
    notify_sms: el('req-sms').checked ? 1 : 0,
    notify_email: el('req-email').checked ? 1 : 0
  };
  const data = await apiFetch('/api/blood-request', { method: 'POST', body: JSON.stringify(body) });
  if (!data) return;
  if (data.error) { errBox.textContent = data.error; errBox.classList.remove('hidden'); return; }
  msgBox.textContent = data.message; msgBox.classList.remove('hidden');
}

async function renderDonors() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  loadDonorsTable(null);
}

async function loadDonorsTable(bgFilter) {
  const url = bgFilter ? '/api/donors?blood_group=' + encodeURIComponent(bgFilter) : '/api/donors';
  const donors = await apiFetch(url);
  if (!donors) return;
  const bgs = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];
  const filterHtml =
    '<div class="filter-bar">' +
      '<button class="filter-pill' + (!bgFilter ? ' active' : '') + '" onclick="loadDonorsTable(null)">All</button>' +
      bgs.map(function (b) {
        return '<button class="filter-pill' + (bgFilter === b ? ' active' : '') + '" onclick="loadDonorsTable(\'' + b + '\')">' + b + '</button>';
      }).join('') +
    '</div>';
  const rows = donors.length
    ? donors.map(function (d) {
        return '<tr><td>' + d.name + '</td><td>' + (d.blood_group || '-') + '</td><td>' + (d.age || '-') + '</td><td>' + (d.address || '-') + '</td>' +
          '<td><span class="distance-tag">&#128205; ' + d.distance_km + ' km</span></td>' +
          '<td>' + (d.available ? '<span style="color:#00897B;font-weight:600">Available</span>' : '<span style="color:#757575">Unavailable</span>') + '</td></tr>';
      }).join('')
    : '<tr><td colspan="6" style="text-align:center;padding:24px;color:#757575">No donors found.</td></tr>';
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Donors</h2></div>' +
    filterHtml +
    '<div class="card"><div class="table-wrap"><table>' +
      '<thead><tr><th>Name</th><th>Blood Group</th><th>Age</th><th>Address</th><th>Distance</th><th>Status</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table></div></div>';
}

async function renderMyRequests() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  const reqs = await apiFetch('/api/blood-requests');
  if (!reqs) return;
  if (!reqs.length) {
    el('main-content').innerHTML =
      '<div class="section-header"><h2 class="section-title">My Requests</h2></div>' +
      '<div class="empty-state"><div class="empty-icon">&#x1FA78;</div><p>No blood requests yet.</p></div>';
    return;
  }
  const cards = reqs.map(function (r) {
    return '<div class="req-card">' +
      '<div class="req-card-top"><div><div class="req-patient">' + r.patient_name + '</div>' +
      '<div class="req-meta">' + r.blood_group + ' &bull; ' + r.units + ' unit(s) &bull; ' + (r.hospital_name || '') + '</div></div>' +
      urgencyBadge(r.urgency) + '</div>' +
      '<div class="req-meta">' + (r.hospital_address || '') + '</div>' +
      '<div class="req-stats">' +
        '<span>Notified <strong>' + r.total_notified + '</strong></span>' +
        '<span>Accepted <strong>' + r.accepted_count + '</strong></span>' +
        '<span>Declined <strong>' + r.rejected_count + '</strong></span>' +
        '<span style="margin-left:auto;color:#757575">' + timeAgo(r.created_at) + '</span>' +
      '</div></div>';
  }).join('');
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">My Requests</h2></div>' +
    '<div class="cards-grid">' + cards + '</div>';
}

async function renderPatientRecords() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  const records = await apiFetch('/api/patient-records');
  if (!records) return;
  const rows = records.length
    ? records.map(function (r) {
        return '<tr><td>' + r.patient_name + '</td><td>' + (r.blood_group || '-') + '</td><td>' +
          (r.age || '-') + '</td><td>' + (r.contact || '-') + '</td><td>' + (r.notes || '-') + '</td><td>' + timeAgo(r.created_at) + '</td></tr>';
      }).join('')
    : '<tr><td colspan="6" style="text-align:center;padding:24px;color:#757575">No records yet.</td></tr>';
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Patient Records</h2>' +
      '<button class="btn-secondary" onclick="openAddRecord()">+ Add Record</button></div>' +
    '<div class="card"><div class="table-wrap"><table>' +
      '<thead><tr><th>Name</th><th>Blood Group</th><th>Age</th><th>Contact</th><th>Notes</th><th>Added</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table></div></div>';
}

function openAddRecord() {
  openModal(
    '<h3 style="margin-bottom:20px;font-size:1.1rem;font-weight:700">Add Patient Record</h3>' +
    '<div class="form-group"><label>Patient Name</label><input id="pr-name" type="text"/></div>' +
    '<div class="form-grid-2">' +
      '<div class="form-group"><label>Blood Group</label>' +
        '<select id="pr-bg"><option value="">Select</option><option>A+</option><option>A-</option><option>B+</option><option>B-</option><option>AB+</option><option>AB-</option><option>O+</option><option>O-</option></select>' +
      '</div>' +
      '<div class="form-group"><label>Age</label><input id="pr-age" type="number"/></div>' +
    '</div>' +
    '<div class="form-group"><label>Contact</label><input id="pr-contact" type="text"/></div>' +
    '<div class="form-group"><label>Notes</label><textarea id="pr-notes" rows="3"></textarea></div>' +
    '<div id="pr-err" class="form-error hidden"></div>' +
    '<button class="btn-primary" onclick="submitPatientRecord()">Save Record</button>'
  );
}

async function submitPatientRecord() {
  const errBox = el('pr-err');
  errBox.classList.add('hidden');
  const body = {
    patient_name: el('pr-name').value.trim(),
    blood_group: el('pr-bg').value,
    age: parseInt(el('pr-age').value) || null,
    contact: el('pr-contact').value.trim(),
    notes: el('pr-notes').value.trim()
  };
  if (!body.patient_name) { errBox.textContent = 'Patient name is required.'; errBox.classList.remove('hidden'); return; }
  const data = await apiFetch('/api/patient-records', { method: 'POST', body: JSON.stringify(body) });
  if (!data) return;
  if (data.error) { errBox.textContent = data.error; errBox.classList.remove('hidden'); return; }
  closeModal(); renderPatientRecords();
}

// ═════════════════════════════════════════════════════════════════════════════
// DONOR FEATURES
// ═════════════════════════════════════════════════════════════════════════════

async function renderDonorDashboard() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  const s = await apiFetch('/api/stats');
  if (!s) return;
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Dashboard</h2></div>' +
    '<div class="stats-grid" style="grid-template-columns:repeat(3,1fr)">' +
      '<div class="stat-card"><div class="stat-num">' + s.pending + '</div><div class="stat-label">Pending Requests</div></div>' +
      '<div class="stat-card teal"><div class="stat-num">' + s.accepted + '</div><div class="stat-label">Accepted</div></div>' +
      '<div class="stat-card amber"><div class="stat-num">' + s.rejected + '</div><div class="stat-label">Declined</div></div>' +
    '</div>' +
    '<div class="card"><p style="color:#757575;font-size:.9rem">Hi <strong>' + currentUser.name + '</strong>! Check <em>Blood Requests</em> to see if anyone nearby needs your blood type.</p></div>';
}

async function renderDonorRequests() {
  el('main-content').innerHTML = '<p style="padding:24px;color:#757575">Loading...</p>';
  const reqs = await apiFetch('/api/blood-requests');
  if (!reqs) return;
  if (!reqs.length) {
    el('main-content').innerHTML =
      '<div class="section-header"><h2 class="section-title">Blood Requests</h2></div>' +
      '<div class="empty-state"><div class="empty-icon">&#x1FA78;</div><p>No blood requests for your blood group yet.</p></div>';
    return;
  }
  const cards = reqs.map(function (r) {
    let actionHtml;
    if (!r.my_response) {
      actionHtml = '<div class="action-btns">' +
        '<button class="btn-accept" onclick="respondToRequest(' + r.id + ',\'accepted\')">Accept</button>' +
        '<button class="btn-reject" onclick="respondToRequest(' + r.id + ',\'rejected\')">Reject</button>' +
        '</div>';
    } else if (r.my_response === 'accepted') {
      actionHtml = '<div class="action-btns"><span class="response-label-accepted">&#10003; You accepted</span></div>';
    } else {
      actionHtml = '<div class="action-btns"><span class="response-label-rejected">&#10007; You declined</span></div>';
    }
    return '<div class="req-card">' +
      '<div class="req-card-top"><div><div class="req-patient">' + r.patient_name + '</div>' +
      '<div class="req-meta">' + r.blood_group + ' &bull; ' + r.units + ' unit(s)</div></div>' +
      urgencyBadge(r.urgency) + '</div>' +
      '<div class="req-meta" style="margin-bottom:8px">' + (r.hospital_name || '') + ' &bull; ' + (r.hospital_address || '') + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
        '<span class="distance-tag">&#128205; ' + r.distance_km + ' km away</span>' +
        '<span style="font-size:.8rem;color:#757575">Dr. ' + (r.doctor_name || '') + '</span>' +
        '<span style="font-size:.8rem;color:#757575;margin-left:auto">' + timeAgo(r.created_at) + '</span>' +
      '</div>' +
      actionHtml + '</div>';
  }).join('');
  el('main-content').innerHTML =
    '<div class="section-header"><h2 class="section-title">Blood Requests</h2></div>' +
    '<div class="cards-grid">' + cards + '</div>';
}

async function respondToRequest(requestId, response) {
  const data = await apiFetch('/api/respond', { method: 'POST', body: JSON.stringify({ request_id: requestId, response: response }) });
  if (!data) return;
  if (data.error) { alert(data.error); return; }
  renderDonorRequests();
}

// ═════════════════════════════════════════════════════════════════════════════
// NOTIFICATIONS
// ═════════════════════════════════════════════════════════════════════════════

async function loadNotifications() {
  const data = await apiFetch('/api/notifications');
  if (!data) return;
  const badge = el('notif-badge');
  if (data.unread > 0) {
    badge.textContent = data.unread;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
  el('notif-list').innerHTML = data.notifications.length
    ? data.notifications.map(function (n) {
        return '<div class="notif-item' + (n.read ? '' : ' unread') + '">' +
          '<div class="notif-msg">' + n.message + '</div>' +
          '<div class="notif-time">' + timeAgo(n.created_at) + '</div>' +
          '</div>';
      }).join('')
    : '<div style="padding:20px;text-align:center;color:#757575;font-size:.85rem">No notifications yet.</div>';
}

function toggleNotifications() {
  const panel = el('notif-panel');
  if (panel.classList.contains('hidden')) {
    panel.classList.remove('hidden');
    loadNotifications();
  } else {
    panel.classList.add('hidden');
  }
}

async function markAllRead() {
  await apiFetch('/api/notifications/read', { method: 'POST' });
  loadNotifications();
}

// Close panel on outside click
document.addEventListener('click', function (e) {
  const wrap = document.querySelector('.notif-wrap');
  if (wrap && !wrap.contains(e.target)) {
    const panel = el('notif-panel');
    if (panel) panel.classList.add('hidden');
  }
});
