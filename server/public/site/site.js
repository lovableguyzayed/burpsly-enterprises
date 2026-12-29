// Contact form of the website. Messages arrive in the admin panel under Support & Disputes.
const form = document.getElementById('form');
for (const a of document.querySelectorAll('[data-topic]')) a.addEventListener('click', () => { form.topic.selectedIndex = Number(a.dataset.topic); });
if (form) form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const say = document.getElementById('result'), button = form.querySelector('button');
  const digits = form.phone.value.replace(/\D/g, ''), phone = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits, body = form.body.value.trim();
  const mark = (field, text) => { field.setAttribute('aria-invalid', String(Boolean(text))); field.nextElementSibling.textContent = text; };
  const badPhone = !/^[6-9]\d{9}$/.test(phone);
  mark(form.phone, badPhone ? form.dataset.phone : ''); mark(form.body, body ? '' : form.dataset.msg);
  say.textContent = ''; say.className = '';
  if (badPhone) return form.phone.focus();
  if (!body) return form.body.focus();
  button.disabled = true;
  try {
    const r = await fetch('/api/support/public', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone, body, topic: form.topic.value, role: form.topic.selectedOptions[0].dataset.role }) });
    if (!r.ok) throw Error((await r.json().catch(() => ({}))).error);
    form.reset(); say.textContent = form.dataset.sent;
  } catch (err) { say.className = 'bad'; say.textContent = err instanceof TypeError || !err.message ? form.dataset.offline : err.message; }
  button.disabled = false;
});
