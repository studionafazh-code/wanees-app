const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const fmt = new Intl.DateTimeFormat('ar-SA', { numberingSystem: 'arab' });
let userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh';
const dateKey = value => new Intl.DateTimeFormat('en-CA', { timeZone: userTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
let tasks = [];
let signedIn = false;
let signedEmail = '';
let filter = 'all';
let callMode = false;
let recognition = null;
let callBusy = false;
let chatBusy = false;
let services = { authReady: false, aiReady: false };

function toast(message) {
  const item = $('#toast');
  item.textContent = message;
  item.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => item.classList.remove('show'), 3200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `تعذّر إكمال الطلب (${response.status})`);
  return data;
}

function localDate(date) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: userTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = type => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function localDateTimeToIso(dateValue, timeValue) {
  const [year, month, day] = dateValue.split('-').map(Number);
  const [hour, minute] = timeValue.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let instant = target;
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = new Intl.DateTimeFormat('en', { timeZone: userTimezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
    const part = type => Number(parts.find(item => item.type === type)?.value);
    instant += target - Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));
  }
  return new Date(instant).toISOString();
}
let today = localDate(new Date());

const kindMeta = {
  meeting: ['◷', 'موعد', ''], task: ['✓', 'مهمة', 'blue'],
  errand: ['↗', 'مشوار', 'green'], event: ['✧', 'مناسبة', 'green'],
  deadline: ['!', 'موعد نهائي', 'blue']
};

function render() {
  today = localDate(new Date());
  const list = [...tasks].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const todayList = list.filter(task => localDate(new Date(task.startsAt)) === today);
  const finished = todayList.filter(task => task.completedAt).length;
  $('#today-label').textContent = fmt.format(new Date());
  $('#greeting-day').textContent = new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  $('.card-date').textContent = new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, day: 'numeric', month: 'long' }).format(new Date());
  $('.focus-number').textContent = fmt.format(todayList.length);
  $('.focus-copy p').textContent = todayList.length
    ? `${fmt.format(finished)} من ${fmt.format(todayList.length)} اكتملت.`
    : (signedIn ? 'ما عندك شي مسجّل اليوم.' : 'سجّل دخولك لعرض جدولك المحفوظ.');
  $('.progress-track span').style.width = `${todayList.length ? Math.round(finished / todayList.length * 100) : 0}%`;
  $('.progress-note span:last-child').textContent = `${fmt.format(finished)} من ${fmt.format(todayList.length)}`;
  $('.section-heading:not(.compact) .count-pill').textContent = fmt.format(todayList.length);

  $('#schedule-list').innerHTML = todayList.length ? todayList.map(task => {
    const [icon, label, color] = kindMeta[task.kind] || kindMeta.task;
    const date = new Date(task.startsAt);
    const time = new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, hour: 'numeric', minute: '2-digit' }).format(date);
    return `<div class="schedule-row"><span class="schedule-time">${time}</span><span class="schedule-bar ${color}"></span><div class="schedule-info"><strong>${escapeHtml(task.title)}</strong><small>${label}${task.completedAt ? ' · مكتملة' : ''}</small></div><span class="schedule-icon ${color}">${icon}</span></div>`;
  }).join('') : `<div class="schedule-row"><div class="schedule-info"><strong>${signedIn ? 'ما فيه مواعيد اليوم' : 'جدولك ينتظرك'}</strong><small>${signedIn ? 'أضف اللي تحتاج تتذكره.' : 'سجّل دخولك عشان تظهر بياناتك هنا.'}</small></div></div>`;

  const visible = list.filter(task => filter === 'all' || (filter === 'today'
    ? localDate(new Date(task.startsAt)) === today
    : localDate(new Date(task.startsAt)) > today));
  $('#task-list').innerHTML = visible.length ? visible.map(task => {
    const date = new Date(task.startsAt);
    const [icon, label] = kindMeta[task.kind] || kindMeta.task;
    const time = new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, hour: 'numeric', minute: '2-digit' }).format(date);
    return `<div class="task-row ${task.completedAt ? 'is-done' : ''}"><button class="check ${task.completedAt ? 'done' : ''}" data-complete="${task.id}" aria-label="${task.completedAt ? 'إلغاء الإنجاز' : 'تمت المهمة'}">${task.completedAt ? '✓' : ''}</button><div class="task-copy"><strong>${escapeHtml(task.title)}</strong><small>${new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, weekday: 'long', day: 'numeric', month: 'long' }).format(date)} · ${label}</small></div><span class="task-time">${time}</span><button class="more" data-delete="${task.id}" aria-label="حذف المهمة">×</button></div>`;
  }).join('') : `<div class="task-row"><div class="task-copy"><strong>${signedIn ? 'ما فيه مهام محفوظة' : 'سجّل دخولك عشان تبدأ'}</strong><small>${signedIn ? 'أضف مهمة من الزر فوق.' : 'ما ضفت بيانات تجريبية. سجّل دخولك لربط مهامك بحسابك.'}</small></div></div>`;

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(); date.setDate(date.getDate() + i); return date;
  });
  $('#week-range').textContent = `${fmt.format(days[0].getDate())} — ${fmt.format(days[6].getDate())} ${new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, month: 'long' }).format(days[6])}`;
  $('#week-days').innerHTML = days.map(date => {
    const key = localDate(date);
    return `<div class="day ${key === today ? 'active' : ''} ${list.some(task => localDate(new Date(task.startsAt)) === key) ? 'has' : ''}">${new Intl.DateTimeFormat('ar-SA', { timeZone: userTimezone, weekday: 'short' }).format(date)}<b>${fmt.format(Number(localDate(date).slice(-2)))}</b></div>`;
  }).join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

async function loadTasks() {
  const from = new Date(Date.now() - 86400000).toISOString();
  const to = new Date(Date.now() + 14 * 86400000).toISOString();
  const data = await api(`/api/tasks?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  tasks = data.tasks;
  render();
}

function showView(name) {
  $$('.page-view').forEach(page => page.classList.toggle('active', page.id === `view-${name}`));
  $$('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === name));
  if (name === 'chat' && !signedIn) $('#ai-status').textContent = 'سجّل دخولك لتفعيل المساعد الذكي';
}
$$('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
$$('[data-filter]').forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  $$('[data-filter]').forEach(item => item.classList.toggle('active', item === button));
  render();
}));

function openTask() {
  if (!signedIn) return toast('سجّل دخولك أول عشان تحفظ المهمة بحسابك.');
  $('#task-date').value = today;
  $('#task-time').value = '';
  $('#task-dialog').showModal();
  setTimeout(() => $('#task-title').focus(), 100);
}
$('#add-task').onclick = $('#quick-add').onclick = openTask;
$('#task-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!signedIn) return toast('سجّل دخولك أول.');
  const title = $('#task-title').value.trim();
    const startsAt = localDateTimeToIso($('#task-date').value, $('#task-time').value || '09:00');
  try {
    await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title, kind: $('#task-kind').value, startsAt, reminderMinutes: 30 }) });
    await loadTasks(); $('#task-dialog').close(); toast('انحفظت المهمة بحسابك.');
  } catch (error) { toast(error.message); }
});
$('#task-list').addEventListener('click', async event => {
  const completeId = event.target.closest('[data-complete]')?.dataset.complete;
  const deleteId = event.target.closest('[data-delete]')?.dataset.delete;
  if (completeId) {
    const task = tasks.find(item => item.id === completeId);
    try { await api(`/api/tasks/${completeId}`, { method: 'PATCH', body: JSON.stringify({ completedAt: task.completedAt ? null : new Date().toISOString() }) }); await loadTasks(); }
    catch (error) { toast(error.message); }
  }
  if (deleteId) {
    try { await api(`/api/tasks/${deleteId}`, { method: 'DELETE' }); await loadTasks(); toast('انحذفت المهمة.'); }
    catch (error) { toast(error.message); }
  }
});

function addBubble(text, role) {
  const bubble = document.createElement('div'); bubble.className = `bubble ${role}`; bubble.textContent = text;
  $('#chat-messages').append(bubble); $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
  return bubble;
}
function clearChatPlaceholder() { $('.empty-chat', $('#chat-messages'))?.remove(); }
async function loadMessages() {
  const data = await api('/api/messages');
  const panel = $('#chat-messages'); panel.replaceChildren();
  if (!data.messages.length) { const empty = document.createElement('div'); empty.className = 'empty-chat'; empty.textContent = 'ما فيه رسائل سابقة. اكتب لي أو اضغط المايك وابدأ من عندك.'; panel.append(empty); return; }
  for (const message of data.messages) addBubble(message.content, message.role === 'assistant' ? 'assistant' : 'user');
}

function speak(text, after = null) {
  if (!('speechSynthesis' in window)) { toast('النطق الصوتي غير مدعوم في هذا المتصفح.'); after?.(); return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ar-SA'; utterance.rate = .92;
  const voice = speechSynthesis.getVoices().find(item => item.lang.toLowerCase().startsWith('ar'));
  if (voice) utterance.voice = voice;
  utterance.onend = () => after?.(); utterance.onerror = () => after?.();
  speechSynthesis.speak(utterance);
}
$('#speak-brief').onclick = () => speak($('#brief-copy').textContent);

async function sendMessage(text) {
  const message = text.trim();
  if (!message || chatBusy) return;
  if (!signedIn) { toast('سجّل دخولك أول لتشغيل المساعد الذكي.'); showView('settings'); return; }
  chatBusy = true; $('#send-chat').disabled = true; clearChatPlaceholder(); addBubble(message, 'user'); $('#chat-input').value = '';
  const pending = addBubble('قاعد أفهم طلبك…', 'assistant');
  try {
    const data = await api('/api/chat', { method: 'POST', body: JSON.stringify({ message }) });
    pending.textContent = data.reply;
    if (Array.isArray(data.tasks)) { tasks = data.tasks; render(); }
    if (callMode) speak(data.reply, listenForCall);
  } catch (error) {
    pending.remove(); toast(error.message);
    if (callMode) speak('ما قدرت أوصل للمساعد الحين. تأكد من الاتصال وإعداد الخدمة، وجرب مرة ثانية.', listenForCall);
  } finally { chatBusy = false; $('#send-chat').disabled = false; }
}
$('#send-chat').onclick = () => sendMessage($('#chat-input').value);
$('#chat-input').addEventListener('keydown', event => { if (event.key === 'Enter') sendMessage(event.currentTarget.value); });

function listenForCall() {
  if (!callMode || callBusy) return;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { toast('التعرّف على الكلام غير مدعوم هنا. جرّب Chrome أو Edge.'); stopCall(); return; }
  recognition = new Recognition(); recognition.lang = 'ar-SA'; recognition.interimResults = false; recognition.maxAlternatives = 1;
  recognition.onstart = () => $('#mic-btn').classList.add('listening');
  recognition.onresult = event => { const text = event.results[0][0].transcript; sendMessage(text); };
  recognition.onerror = event => { if (event.error !== 'no-speech' && callMode) toast('ما ضبط التقاط الصوت. تأكد من إذن المايك.'); };
  recognition.onend = () => { $('#mic-btn').classList.remove('listening'); if (callMode && !chatBusy && !speechSynthesis.speaking) setTimeout(listenForCall, 450); };
  try { recognition.start(); } catch { $('#mic-btn').classList.remove('listening'); }
}
function stopCall() {
  callMode = false; callBusy = false; recognition?.stop(); speechSynthesis.cancel();
  $('#call-btn').classList.remove('active'); $('#mic-btn').classList.remove('listening');
}
$('#mic-btn').onclick = () => {
  if (!signedIn) return toast('سجّل دخولك أول لتشغيل المساعد الذكي.');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return toast('الإملاء الصوتي غير مدعوم هنا. جرّب Chrome أو Edge.');
  if (callMode) { recognition?.stop(); return; }
  recognition = new Recognition(); recognition.lang = 'ar-SA'; recognition.interimResults = false;
  recognition.onstart = () => $('#mic-btn').classList.add('listening');
  recognition.onresult = event => { $('#mic-btn').classList.remove('listening'); sendMessage(event.results[0][0].transcript); };
  recognition.onerror = () => { $('#mic-btn').classList.remove('listening'); toast('ما ضبط التقاط الصوت. تأكد من إذن المايك.'); };
  recognition.onend = () => $('#mic-btn').classList.remove('listening');
  try { recognition.start(); } catch { toast('تعذّر تشغيل المايك.'); }
};
$('#call-btn').onclick = () => {
  if (!signedIn) return toast('سجّل دخولك أول لتشغيل المساعد الذكي.');
  if (callMode) { stopCall(); toast('قفلت وضع المكالمة.'); return; }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition || !('speechSynthesis' in window)) return toast('وضع الصوت يحتاج Chrome أو Edge مع إذن المايك.');
  callMode = true; $('#call-btn').classList.add('active');
  speak('يا هلا فيك، أنا ونيس. وش ودّك نتكلم عنه؟', listenForCall);
};

$$('[data-persona]').forEach(button => button.addEventListener('click', async () => {
  $$('[data-persona]').forEach(item => item.classList.toggle('active', item === button));
  if (!signedIn) return toast('سجّل دخولك عشان نحفظ اختيارك بحسابك.');
  try { await api('/api/me', { method: 'PATCH', body: JSON.stringify({ persona: button.dataset.persona }) }); if (currentUser) currentUser.persona = button.dataset.persona; toast(`تم اختيار الشخصية ${button.dataset.persona}.`); }
  catch (error) { toast(error.message); }
}));

const authDialog = $('#auth-dialog'); let codeRequested = false;
let currentUser = null;
function setAccount(user) {
  currentUser = user || null;
  signedIn = !!user; signedEmail = user?.email || '';
  if (user?.timezone) userTimezone = user.timezone;
  if (user?.country && user?.timezone) $('#country').value = `${user.country}|${user.timezone}`;
  if (user?.persona) $$('[data-persona]').forEach(item => item.classList.toggle('active', item.dataset.persona === user.persona));
  $('#account-label').textContent = user ? 'حسابك متصل' : 'ما فيه حساب متصل';
  $('#account-detail').textContent = user ? signedEmail : 'سجّل دخولك لحفظ مهامك وتشغيل الذكاء الاصطناعي.';
  $('#auth-open').textContent = user ? 'إدارة الحساب' : 'دخول بالبريد';
  $('#ai-status').textContent = !user ? 'سجّل دخولك لتفعيل المساعد الذكي' : services.aiReady ? 'المساعد الذكي جاهز' : 'الذكاء الاصطناعي غير مفعّل على السيرفر';
}
$('#auth-open').onclick = () => {
  codeRequested = false; $('#auth-title').textContent = signedIn ? 'حسابك متصل' : 'دخول برمز البريد';
  $('#auth-copy').textContent = signedIn ? 'تقدر تسجّل خروجك من الحساب.' : 'نرسل رمز دخول مؤقت إلى بريدك.';
  $('#auth-email').disabled = signedIn; $('#auth-email').value = signedEmail;
  $('#code-wrap').hidden = true; $('#logout-btn').hidden = !signedIn; $('#auth-submit').hidden = signedIn;
  authDialog.showModal();
};
$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault(); const email = $('#auth-email').value.trim().toLowerCase();
  try {
    if (!codeRequested) {
      await api('/api/auth/request', { method: 'POST', body: JSON.stringify({ email }) });
      codeRequested = true; $('#auth-email').disabled = true; $('#code-wrap').hidden = false;
      $('#auth-title').textContent = 'شيّك بريدك'; $('#auth-copy').textContent = 'اكتب رمز الدخول اللي وصلك.';
      $('#auth-submit').textContent = 'تأكيد الدخول'; $('#auth-code').focus(); return;
    }
    await api('/api/auth/verify', { method: 'POST', body: JSON.stringify({ email, code: $('#auth-code').value.trim() }) });
    const { user } = await api('/api/me'); setAccount(user); await loadTasks(); await loadMessages(); authDialog.close();
    toast('تم تسجيل الدخول.');
  } catch (error) { toast(error.message); }
});
$('#logout-btn').onclick = async () => {
  try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch (error) { toast(error.message); return; }
  stopCall(); setAccount(null); tasks = []; render();
  $('#chat-messages').replaceChildren(); const empty = document.createElement('div'); empty.className = 'empty-chat'; empty.textContent = 'سجّل دخولك عشان تظهر محادثاتك.'; $('#chat-messages').append(empty);
  authDialog.close();
};

$('#country').addEventListener('change', async event => {
  if (!signedIn) return toast('سجّل دخولك عشان نحفظ الدولة بحسابك.');
  try { await api('/api/me', { method: 'PATCH', body: JSON.stringify({ country: event.target.value }) }); userTimezone = event.target.value.split('|')[1]; if (currentUser) { [currentUser.country, currentUser.timezone] = event.target.value.split('|'); } render(); toast('تم تحديث الدولة والمنطقة الزمنية.'); }
  catch (error) { toast(error.message); }
});

$('#attach-btn').onclick = () => {
  if (!signedIn) return toast('سجّل دخولك أول عشان تضيف لقطة لحسابك.');
  $('#chat-image').click();
};
$('#chat-image').addEventListener('change', async event => {
  const file = event.target.files?.[0]; event.target.value = '';
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) return toast('الصورة لازم تكون أقل من ٤ ميغابايت.');
  clearChatPlaceholder(); addBubble('أرسلت لقطة شاشة لاستخراج مهمة منها.', 'user');
  const pending = addBubble('قاعد أراجع الصورة…', 'assistant'); $('#attach-btn').disabled = true;
  try {
    const form = new FormData(); form.append('image', file);
    const response = await fetch('/api/extract', { method: 'POST', credentials: 'same-origin', body: form });
    const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || 'تعذر قراءة الصورة.');
    pending.textContent = data.reply;
    if (data.task) {
      $('#task-title').value = data.task.title; $('#task-kind').value = data.task.kind;
      const date = new Date(data.task.startsAt); $('#task-date').value = localDate(date);
      const timeParts = new Intl.DateTimeFormat('en-GB', { timeZone: userTimezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
      $('#task-time').value = `${timeParts.find(part => part.type === 'hour')?.value || '09'}:${timeParts.find(part => part.type === 'minute')?.value || '00'}`;
      $('#task-dialog').showModal(); toast('راجع تفاصيل المهمة واضغط أضفها إذا كانت صحيحة.');
    }
  } catch (error) { pending.remove(); toast(error.message); }
  finally { $('#attach-btn').disabled = false; }
});

$('#notify-btn').onclick = async () => {
  if (!('Notification' in window)) return toast('إشعارات المتصفح غير مدعومة هنا.');
  if (!signedIn) return toast('سجّل دخولك أول عشان نربط التذكيرات بحسابك.');
  if (!services.pushPublicKey) return toast('إرسال الإشعارات يحتاج إعداد مفتاح Web Push على السيرفر.');
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return toast('الإشعارات غير مفعّلة.');
    const registration = await navigator.serviceWorker.ready;
    const applicationServerKey = Uint8Array.from(atob(services.pushPublicKey.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: subscription.toJSON() }) });
    toast('تم تفعيل تذكيرات ونيس على هالجهاز.');
  } catch (error) { toast(error.message || 'ما ضبط تفعيل الإشعارات.'); }
};

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
api('/api/status').then(status => { services = status; setAccount(currentUser); }).catch(() => {});
api('/api/me').then(async ({ user }) => {
  setAccount(user); await Promise.all([loadTasks(), loadMessages()]);
}).catch(() => { setAccount(null); tasks = []; render(); });
render();
