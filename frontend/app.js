const views = [...document.querySelectorAll('.view')];
const navigation = document.getElementById('navigation');
const menuToggle = document.querySelector('.menu-toggle');
const labels = { resumen: 'Resumen', pulse: 'Responder el Pulse', resultados: 'Resultados', fuentes: 'Fuentes de datos', asistente: 'Asistente documental' };

function showView(focusHeading = false) {
  const requested = window.location.hash.slice(1);
  const selected = Object.hasOwn(labels, requested) ? requested : 'resumen';
  for (const view of views) {
    view.hidden = view.id !== selected;
  }
  for (const link of navigation.querySelectorAll('nav a')) {
    if (link.hash === `#${selected}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  navigation.classList.remove('open');
  menuToggle.setAttribute('aria-expanded', 'false');
  document.title = `${labels[selected]} · Compliance Culture Intelligence`;
  if (focusHeading) document.getElementById(`${selected}-heading`).focus();
}

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  document.getElementById('workspace').focus();
});

window.addEventListener('hashchange', () => showView(true));
menuToggle.addEventListener('click', () => {
  const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
  navigation.classList.toggle('open', !expanded);
  menuToggle.setAttribute('aria-expanded', String(!expanded));
});
navigation.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    navigation.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.focus();
  }
});

document.getElementById('source-filter').addEventListener('change', (event) => {
  let visible = 0;
  for (const source of document.querySelectorAll('.source')) {
    source.hidden = event.target.value !== 'all' && source.dataset.access !== event.target.value;
    if (!source.hidden) visible += 1;
  }
  document.getElementById('filter-result').textContent = `${visible} ${visible === 1 ? 'fuente' : 'fuentes'}`;
});
document.querySelector('.composer').addEventListener('submit', (event) => event.preventDefault());
showView();
