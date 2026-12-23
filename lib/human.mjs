// Human-looking browser actions for demo videos: a visible cursor that glides along curves,
// a click ripple, natural typing and pauses. Use these instead of page.click / page.fill.

const CURSOR_JS = (touch) => {
  if (window.__demoCursor || window.__demoTouch) return;
  // demo polish: hide the real OS pointer, scrollbars and the Next.js dev badge
  const st = document.createElement('style');
  st.textContent = `*,*::before,*::after{cursor:none!important}
    html{scrollbar-width:none} ::-webkit-scrollbar{display:none}
    nextjs-portal{display:none!important}`;
  const addStyle = () => (document.head || document.documentElement).appendChild(st);
  document.documentElement ? addStyle() : document.addEventListener('DOMContentLoaded', addStyle);
  if (touch) {
    // Phone: no cursor. A soft fingertip dot, like iOS "show touches": fades in as the finger lands,
    // follows swipes, and lifts off with a small spread.
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', left: '-22px', top: '-22px', width: '44px', height: '44px', borderRadius: '50%',
      background: 'rgba(40,40,40,.28)', border: '1.5px solid rgba(255,255,255,.75)', boxShadow: '0 1px 6px rgba(0,0,0,.25)',
      zIndex: 2147483647, pointerEvents: 'none', opacity: '0', transform: 'translate(-200px,-200px) scale(1.25)',
      transition: 'opacity .14s ease-out, transform .14s ease-out' });
    const add = () => document.documentElement.appendChild(d);
    document.documentElement ? add() : document.addEventListener('DOMContentLoaded', add);
    const at = (x, y, sc) => `translate(${x}px,${y}px) scale(${sc})`;
    window.__demoTouch = {
      down(x, y) { d.style.transition = 'none'; d.style.transform = at(x, y, 1.25); d.style.opacity = '0';
        d.getBoundingClientRect(); d.style.transition = 'opacity .14s ease-out, transform .14s ease-out';
        d.style.opacity = '1'; d.style.transform = at(x, y, 1); },
      move(x, y) { d.style.transition = 'opacity .14s ease-out'; d.style.transform = at(x, y, 1); },
      up(x, y) { d.style.transition = 'opacity .3s ease-out, transform .3s ease-out'; d.style.opacity = '0';
        d.style.transform = at(x, y, 1.5); },
    };
    return;
  }
  const c = document.createElement('div');
  c.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28"><path d="M5 3 L5 22 L10 17 L13.5 25 L17 23.5 L13.5 15.8 L20.5 15.8 Z"
    fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none',
    transform: 'translate(-100px,-100px)', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' });
  const add = () => document.documentElement.appendChild(c);
  document.documentElement ? add() : document.addEventListener('DOMContentLoaded', add);
  window.__demoCursor = c;
  window.__demoPos = window.__demoPos || { x: -100, y: -100 };
  document.addEventListener('mousemove', (e) => {
    window.__demoPos = { x: e.clientX, y: e.clientY };
    c.style.transform = `translate(${e.clientX - 5}px,${e.clientY - 3}px)`;
  }, true);
  document.addEventListener('mousedown', (e) => {
    const r = document.createElement('div');
    Object.assign(r.style, { position: 'fixed', left: e.clientX - 18 + 'px', top: e.clientY - 18 + 'px', width: '36px',
      height: '36px', borderRadius: '50%', background: 'rgba(59,130,246,.35)', zIndex: 2147483646,
      pointerEvents: 'none', transform: 'scale(.3)', opacity: '1', transition: 'transform .45s ease-out, opacity .45s ease-out' });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(1.4)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 600);
  }, true);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic

export class Human {
  // touch: true = phone. Taps with a fingertip dot, swipes to scroll, types at thumb speed; no cursor.
  constructor(page, { speed = 1, touch = false } = {}) {
    this.page = page; this.speed = speed; this.touch = touch; this.pos = { x: 800, y: 500 };
  }
  async install() {
    await this.page.addInitScript(CURSOR_JS, this.touch);
    if (this.touch) { this.cdp = await this.page.context().newCDPSession(this.page); return; }
    // keep the cursor where it was after navigations
    this.page.on('load', () => this.page.mouse.move(this.pos.x, this.pos.y).catch(() => {}));
  }
  #dot(fn, x, y) { return this.page.evaluate(([f, x, y]) => window.__demoTouch?.[f](x, y), [fn, x, y]).catch(() => {}); }
  #touch(type, pts) { return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, radiusX: 11, radiusY: 11, force: 1 })) }); }

  // Phone tap: the finger lands (dot fades in), presses briefly, lifts.
  async tap(x, y) {
    await this.#dot('down', x, y); await sleep(rand(110, 160));
    await this.#touch('touchStart', [[x, y]]); await sleep(rand(70, 120));
    await this.#touch('touchEnd', []); await this.#dot('up', x, y);
    this.pos = { x, y };
    await this.pause(rand(250, 450));
  }

  // Phone swipe: drag the page by dy pixels (positive = content moves up, like scrolling down),
  // fast in the middle, slowing at the end so there is no fling.
  async swipe(dy, { x } = {}) {
    const vw = this.page.viewportSize();
    x ??= vw.width * rand(0.55, 0.7);
    const span = Math.min(Math.abs(dy), vw.height * 0.6), y0 = dy > 0 ? vw.height * 0.72 : vw.height * 0.28;
    let left = Math.abs(dy);
    while (left > 1) {
      const step = Math.min(left, span), dir = Math.sign(dy);
      const dur = (220 + step * 0.9) / this.speed;
      await this.#dot('down', x, y0); await sleep(90);
      await this.#touch('touchStart', [[x, y0]]);
      // driven by the clock, as fast as Chrome accepts events, so every video frame shows a new position
      const start = Date.now();
      for (let done = false; !done;) {
        const k = Math.min(1, (Date.now() - start) / dur); done = k >= 1;
        const t = 1 - Math.pow(1 - k, 2.4);                  // ease-out: finger slows before lifting
        const y = y0 - dir * step * t, xx = x + Math.sin(t * Math.PI) * 6;
        // not awaited: Chrome acks a touch event only after the next frame, which would halve the rate.
        // It coalesces moves per frame itself.
        this.#touch('touchMove', [[xx, y]]).catch(() => {}); this.#dot('move', xx, y);
        await sleep(8);
      }
      await sleep(60);                                       // hold still before lifting: no momentum
      await this.#touch('touchEnd', []); await this.#dot('up', x, y0 - dir * step);
      left -= step;
      if (left > 1) await sleep(rand(180, 280));
    }
    await this.pause(rand(300, 450));
  }
  pause(ms = 600) { return sleep(ms / this.speed); }

  // Glide to a point along a gentle curve; duration scales with distance (Fitts-like).
  async moveTo(x, y) {
    if (this.touch) { this.pos = { x, y }; return; }      // phones have no cursor
    const { x: x0, y: y0 } = this.pos;
    const d = Math.hypot(x - x0, y - y0);
    if (d < 2) return;
    const dur = Math.min(1100, 250 + d * 0.9) / this.speed;
    const bend = rand(-0.18, 0.18) * d;                      // sideways bow of the path
    const nx = -(y - y0) / d, ny = (x - x0) / d;
    const cx = (x0 + x) / 2 + nx * bend, cy = (y0 + y) / 2 + ny * bend;
    const steps = Math.max(12, Math.round(dur / 16));
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps), u = 1 - t;
      const px = u * u * x0 + 2 * u * t * cx + t * t * x, py = u * u * y0 + 2 * u * t * cy + t * t * y;
      await this.page.mouse.move(px, py);
      await sleep(dur / steps);
    }
    this.pos = { x, y };
  }

  // Move to an element (a point slightly off-centre, like a person), hover briefly.
  async reveal(locator) {
    await locator.waitFor({ state: 'visible' });
    const vh = this.page.viewportSize().height;
    for (let i = 0; i < 6; i++) {
      const b = await locator.boundingBox();
      if (!b) return;
      const top = vh * 0.15, bottom = vh * 0.8;
      if (b.y >= top && b.y + b.height <= bottom) return;
      const target = b.y + b.height / 2 - vh * 0.45;       // bring it a little above the middle
      const max = await this.page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
      const min = await this.page.evaluate(() => -scrollY);
      const dy = Math.max(min, Math.min(max, target));
      if (Math.abs(dy) < 4) return;
      await this.scroll(dy);
    }
  }

  async hover(locator) {
    await this.reveal(locator);
    const b = await locator.boundingBox();
    if (!b) throw new Error('element not visible');
    await this.moveTo(b.x + b.width * rand(0.4, 0.6), b.y + b.height * rand(0.4, 0.6));
    await this.pause(rand(180, 320));
  }

  async click(locator) {
    if (this.touch) {
      await this.reveal(locator);
      const b = await locator.boundingBox();
      if (!b) throw new Error('element not visible');
      return this.tap(b.x + b.width * rand(0.4, 0.6), b.y + b.height * rand(0.4, 0.6));
    }
    await this.hover(locator);
    await this.page.mouse.down(); await sleep(rand(60, 110)); await this.page.mouse.up();
    await this.pause(rand(250, 450));
  }

  // Click into a field and type with natural rhythm (longer gaps after spaces/punctuation).
  async type(locator, text, { mask = false } = {}) {
    await this.click(locator);
    // like a person, nudge the mouse off the text so it doesn't cover what's typed
    const b = await locator.boundingBox();
    if (b && !this.touch) await this.moveTo(this.pos.x + rand(20, 50), b.y + b.height + rand(18, 34));
    for (const ch of text) {
      await this.page.keyboard.type(ch);
      let ms = this.touch ? rand(110, 210) : rand(55, 130);     // thumbs are slower than fingers on a keyboard
      if (' .,@!'.includes(ch)) ms += rand(60, 160);
      if (this.touch && /[A-Z@!0-9]/.test(ch)) ms += rand(80, 160);   // shift / symbol keyboard
      await sleep(ms / this.speed);
    }
    await this.pause(rand(300, 500));
  }

  // Smooth wheel scroll by dy pixels.
  async scroll(dy) {
    if (this.touch) return this.swipe(dy);
    const steps = Math.max(8, Math.round(Math.abs(dy) / 40));
    for (let i = 0; i < steps; i++) { await this.page.mouse.wheel(0, dy / steps); await sleep(18); }
    await this.pause(400);
  }
}
