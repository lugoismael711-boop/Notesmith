// The quick note's box: one line, its project, and whether it's a task. Enter adds it, Esc puts the box away.
const $ = (id) => document.getElementById(id), line = $('line'), proj = $('proj'), list = $('list'), task = $('task'), say = $('say');
let project = '', projects = [], busy = false, timer = 0;

const fit = () => window.quick.size(list.hidden ? 146 : 146 + 10 + list.offsetHeight);
function head() { proj.textContent = project ? `🏗 ${project} ▾` : 'No project ▾'; proj.classList.toggle('none', !project); proj.hidden = !projects.length; }
function hint() { say.className = ''; say.innerHTML = '<kbd>Enter</kbd> adds it'; }
function choose(on) {
  list.hidden = !on;
  proj.setAttribute('aria-expanded', String(on));
  if (on) {
    list.replaceChildren(...[...projects, ''].map((p) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(p === project)); b.dataset.p = p; b.textContent = p || 'No project'; return b; }));
    (list.querySelector('[aria-selected="true"]') || list.firstChild).focus();
  } else line.focus();
  fit();
}
function add(asTask = task.checked) {
  const text = line.value.trim();
  if (!text || busy) return;
  busy = true;
  window.quick.add({ text, project, task: asTask });
  timer = setTimeout(() => { busy = false; say.className = 'bad'; say.textContent = 'That didn’t work. Open Notesmith and try again'; }, 3000);      // (the line stays here)
}
window.quick.onOpen((d) => {
  clearTimeout(timer); busy = false;
  projects = Array.isArray(d.projects) ? d.projects : [];
  if (!line.value) { project = d.project || ''; task.checked = false; }          // (a line left in it is as it was)
  hint(); head(); choose(false); line.select();
});
window.quick.onDone((d) => {
  clearTimeout(timer);
  if (!d || !d.ok) { busy = false; say.className = 'bad'; say.textContent = (d && d.say) || 'That didn’t work'; return; }
  line.value = ''; task.checked = false;
  say.className = 'ok'; say.textContent = '✓ ' + d.say;
  setTimeout(() => { busy = false; window.quick.hide(); hint(); }, 800);
});
proj.addEventListener('click', () => choose(list.hidden));
list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { project = b.dataset.p; head(); choose(false); } });
$('x').addEventListener('click', () => window.quick.hide());
task.addEventListener('change', () => line.focus());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); if (!list.hidden) choose(false); else { line.value = ''; window.quick.hide(); } }
  else if (!list.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const l = [...list.children], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
  else if (e.key === 'Enter' && !e.isComposing && (e.target === line || e.target === task)) { e.preventDefault(); add(e.ctrlKey || task.checked); }
});
