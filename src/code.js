// Shows this project's own source at the foot of the picture, line by line.
const TOKEN = /(\/\/.*$)|('[^']*'|`[^`]*`)|\b(\d[\w.]*)\b|\b(const|let|return|for|if|else|of|function|export|import|from|new|continue)\b/g;
const KINDS = ['note', 'text', 'num', 'key'];

function paint(line) {
  const row = document.createElement('div');
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    row.append(line.slice(at, m.index));
    const bit = document.createElement('span');
    bit.className = KINDS[m.slice(1).findIndex((g) => g !== undefined)];
    bit.textContent = m[0];
    row.append(bit);
    at = m.index + m[0].length;
  }
  row.append(line.slice(at) || '\u00a0');
  return row;
}

export async function startCode(moving) {
  const box = document.querySelector('#code');
  const toggle = document.querySelector('#toggle');
  const roll = box.firstElementChild;
  toggle.addEventListener('click', () => {
    const hidden = document.body.classList.toggle('no-code');
    toggle.setAttribute('aria-pressed', String(!hidden));
  });
  let source;
  try {
    const reply = await fetch(new URL('./garden.js', import.meta.url));
    if (!reply.ok) throw new Error(reply.status);
    source = await reply.text();
  } catch {
    toggle.hidden = true; // the picture works without it
    return;
  }
  const rows = source.trimEnd().split(/\r?\n/).map(paint);
  roll.replaceChildren(...rows);
  let now = 24;
  const show = () => {
    roll.querySelector('.now')?.classList.remove('now');
    rows[now].classList.add('now');
    roll.style.transform = `translateY(${-rows[now].offsetTop}px)`;
  };
  show();
  addEventListener('resize', show);
  if (moving) setInterval(() => {
    if (document.hidden) return;
    now = (now + 1) % rows.length;
    show();
  }, 1100);
}
