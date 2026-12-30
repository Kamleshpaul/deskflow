// Docs page: menu, current section, copy buttons and the settings filter.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const header = $('#header');
const toggle = $('#nav-toggle');
const menu = $('#mobile-menu');

const setMenu = open => {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  menu.hidden = !open;
};
toggle.addEventListener('click', () => setMenu(menu.hidden));
$$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

const sections = $$('.doc-sec');
const links = $$('.doc-side a');
const jump = $('#doc-jump');

const onScroll = () => {
  header.classList.toggle('is-scrolled', scrollY > 12);
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const current = atEnd
    ? sections.at(-1)
    : sections.findLast(s => s.getBoundingClientRect().top < innerHeight * 0.3) ?? sections[0];
  links.forEach(l => {
    const active = l.hash === `#${current.id}`;
    l.classList.toggle('is-active', active);
    if (active) l.setAttribute('aria-current', 'true');
    else l.removeAttribute('aria-current');
  });
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

jump.addEventListener('change', () => { location.hash = jump.value; });

$$('[data-copy]').forEach(btn => {
  const label = $('span', btn);
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById(btn.dataset.copy).textContent.trim());
      btn.classList.add('is-ok');
      label.textContent = 'Copied';
    } catch {
      label.textContent = 'Select text';
    }
    setTimeout(() => {
      btn.classList.remove('is-ok');
      label.textContent = 'Copy';
    }, 1700);
  });
});

const query = $('#env-q');
const groups = $$('.env-group');

const filter = () => {
  const words = query.value.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  groups.forEach(group => {
    const title = $('h3', group).textContent;
    let any = false;
    $$('.env-row', group).forEach(row => {
      const text = `${title} ${row.textContent}`.toLowerCase();
      row.hidden = !words.every(w => text.includes(w));
      if (!row.hidden) { any = true; shown += 1; }
    });
    group.hidden = !any;
  });
  $('#env-count').textContent = `${shown} ${shown === 1 ? 'setting' : 'settings'}`;
  $('#env-none').hidden = shown > 0;
};
query.addEventListener('input', filter);

// A link to one setting must work while the list is filtered.
addEventListener('hashchange', () => {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.hidden) {
    query.value = '';
    filter();
    target.scrollIntoView();
  }
});
