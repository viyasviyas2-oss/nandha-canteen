/* ==========================================================================
   Nandha Canteen – Application Logic (Vanilla ES6+)
   Preserves 100% of original state, storage keys, menu, cart, UPI/COD,
   bill receipt, order tracking, admin dashboard, menu CRUD, & Chart.js.
   ========================================================================== */

import {
  OFFLINE_FALLBACK_STATE,
  SAFE_CHAOS_DELAY_MS,
  getChaosBannerMeta,
  getChaosSeverity,
  getStatusPillMeta,
  getTelemetryBarMeta,
  sendTelemetry,
  startRehearsalBridge,
} from './hooks/useRehearsalBridge.ts';

const SK = 'nc_v3';
const MM_KEY = 'nc_menu_v1';
const UPI = 'albertgideon07-2@okicici';
const ADMIN_U = 'admin';
const ADMIN_P = '1234';

// Clear orders on every page refresh (fresh session - preserved from original)
window.addEventListener('load', () => {
  localStorage.removeItem(SK);
  localStorage.removeItem('nc_last');
});

const MENU = [
  { id: 1, name: 'Dosa',       e: '🥞', d: 'Crispy rice crepe with sambar & chutney',        p: 40, cat: 'Breakfast', t: 5, hot: true  },
  { id: 2, name: 'Idly',       e: '🍚', d: 'Soft steamed rice cakes with sambar',            p: 20, cat: 'Breakfast', t: 4, hot: false },
  { id: 3, name: 'Meals',      e: '🍽️', d: 'Full South Indian meals – rice, sambar, rasam', p: 80, cat: 'Lunch',     t: 8, hot: true  },
  { id: 4, name: 'Fried Rice', e: '🍛', d: 'Flavorful vegetable fried rice',                 p: 60, cat: 'Lunch',     t: 7, hot: false },
  { id: 5, name: 'Tea',        e: '☕', d: 'Hot South Indian filter tea',                    p: 10, cat: 'Beverages', t: 3, hot: true  },
  { id: 6, name: 'Coffee',     e: '☕', d: 'Strong South Indian filter coffee',              p: 15, cat: 'Beverages', t: 3, hot: false },
  { id: 7, name: 'Samosa',     e: '🥐', d: 'Crispy fried samosa with spiced potato',         p: 15, cat: 'Snacks',    t: 4, hot: true  },
  { id: 8, name: 'Pongal',     e: '🥣', d: 'Rice & lentil porridge with ghee',               p: 30, cat: 'Breakfast', t: 5, hot: false },
  { id: 9, name: 'Parota',     e: '🫓', d: 'Flaky layered parota with salna curry',          p: 35, cat: 'Snacks',    t: 7, hot: false },
];

const DEMAND = {
  labels: ['Dosa', 'Meals', 'Tea', 'Coffee', 'Idly', 'Samosa', 'Rice'],
  pct: [40, 30, 20, 10, 8, 7, 5],
  emojis: ['🥞', '🍽️', '☕', '☕', '🍚', '🥐', '🍛'],
  colors: ['#f97316', '#16a34a', '#38bdf8', '#a855f7', '#06b6d4', '#f43f5e', '#84cc16']
};

// High-fidelity generated food photography map
const DISH_IMAGES = {
  'dosa': '/src/assets/images/dish_masala_dosa_1796479718237.jpg',
  'masala dosa': '/src/assets/images/dish_masala_dosa_1796479718237.jpg',
  'idly': '/src/assets/images/dish_idli_sambar_1796479716936.jpg',
  'idli': '/src/assets/images/dish_idli_sambar_1796479716936.jpg',
  'meals': '/src/assets/images/dish_south_meals_1796479718331.jpg',
  'tea': '/src/assets/images/dish_filter_tea_1796479718504.jpg',
  'coffee': '/src/assets/images/dish_filter_tea_1796479718504.jpg',
  'samosa': '/src/assets/images/dish_samosa_snacks_1796479718739.jpg',
  'parota': '/src/assets/images/dish_samosa_snacks_1796479718739.jpg',
};

// ── STATE ──
let user = null;
let cart = []; // [{item, qty}]
let adminInt = null;
let orderPollInt = null;
let chartsOk = false;
let adminRevChartInstance = null;
let currentMenuCat = 'All';
let homeMenuCat = 'All';
let adminStatusFilterVal = 'All';
let mmCurrentCat = 'All';
let pendingDeleteId = null;
let pendingAddItemId = null;
let rehearsalChaosState = { ...OFFLINE_FALLBACK_STATE };
let rehearsalBridge = null;
let isPlacingOrder = false;
let isCheckoutNavigating = false;
let homeCatSwitchToken = 0;
let menuCatSwitchToken = 0;
const pendingCartItemIds = new Set();

// ── STORAGE HELPERS ──
const getOrders = () => {
  try {
    return JSON.parse(localStorage.getItem(SK)) || [];
  } catch {
    return [];
  }
};
const getActiveOrdersCount = () =>
  getOrders().filter((o) => o.status === 'Preparing' || o.status === 'Ready').length;
const saveOrders = (o) => localStorage.setItem(SK, JSON.stringify(o));
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function getMenuItems() {
  try {
    const s = localStorage.getItem(MM_KEY);
    if (s) return JSON.parse(s);
  } catch {
    // ignore parse errors
  }
  localStorage.setItem(MM_KEY, JSON.stringify(MENU));
  return MENU.map((m) => ({ ...m }));
}

function saveMenuItems(items) {
  localStorage.setItem(MM_KEY, JSON.stringify(items));
  const cntEl = document.getElementById('homeMenuCount');
  if (cntEl) cntEl.textContent = String(items.length);
}

function syncGlobalMenu(items) {
  MENU.length = 0;
  items.forEach((i) => MENU.push(i));
  const cntEl = document.getElementById('homeMenuCount');
  if (cntEl) cntEl.textContent = String(MENU.length);
}

// ── CUSTOM DISH PLATE ILLUSTRATION / PHOTO HELPER ──
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCustomSvgArtwork(item) {
  const key = (item.name || '').toLowerCase();
  if (key.includes('rice')) {
    return `
      <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="bgRice" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F7F1E5"/>
            <stop offset="100%" stop-color="#EAE0CE"/>
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill="url(#bgRice)"/>
        <ellipse cx="120" cy="96" rx="68" ry="52" fill="#FFFFFF" stroke="#D8CEBE" stroke-width="2"/>
        <ellipse cx="120" cy="94" rx="54" ry="40" fill="#F9F5EB"/>
        <circle cx="104" cy="84" r="6" fill="#EA580C"/>
        <circle cx="136" cy="88" r="5" fill="#16A34A"/>
        <circle cx="118" cy="104" r="5.5" fill="#F59E0B"/>
        <circle cx="96" cy="100" r="4.5" fill="#16A34A"/>
        <circle cx="138" cy="104" r="4.5" fill="#EA580C"/>
        <path d="M100 60 Q105 46 100 36 M122 56 Q127 42 122 32 M142 60 Q147 46 142 36" stroke="#C2B59B" stroke-width="2" fill="none" stroke-linecap="round"/>
      </svg>`;
  }
  if (key.includes('pongal')) {
    return `
      <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="bgPongal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FAF3E3"/>
            <stop offset="100%" stop-color="#EADBC0"/>
          </linearGradient>
        </defs>
        <rect width="240" height="180" fill="url(#bgPongal)"/>
        <ellipse cx="120" cy="102" rx="62" ry="44" fill="#3F3A34"/>
        <ellipse cx="120" cy="94" rx="54" ry="36" fill="#F5D076"/>
        <ellipse cx="116" cy="92" rx="28" ry="14" fill="#FDE68A"/>
        <circle cx="106" cy="88" r="4.5" fill="#92400E"/>
        <circle cx="130" cy="95" r="4" fill="#78350F"/>
        <circle cx="118" cy="102" r="3.5" fill="#16A34A"/>
        <path d="M106 54 Q111 40 106 30 M132 54 Q137 40 132 30" stroke="#C2B59B" stroke-width="2" fill="none" stroke-linecap="round"/>
      </svg>`;
  }
  return `
    <div class="fmedia-fallback">
      <span style="font-size:2.4rem;">${escapeHtml(item.e || '🍽️')}</span>
      <span style="font-size:0.78rem;font-weight:700;color:#52525B;">${escapeHtml(item.cat || 'Kitchen Special')}</span>
    </div>`;
}

function getDishMediaMarkup(item) {
  const key = (item.name || '').toLowerCase().trim();
  const imgUrl = DISH_IMAGES[key];
  if (imgUrl) {
    return `
      <img
        src="${imgUrl}"
        alt="${escapeHtml(item.name)} – ${escapeHtml(item.d)}"
        referrerpolicy="no-referrer"
        onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
      />
      <div class="fmedia-fallback" style="display:none;">
        <span style="font-size:2.4rem;">${escapeHtml(item.e || '🍽️')}</span>
        <span style="font-size:0.78rem;font-weight:700;color:#52525B;">${escapeHtml(item.name)}</span>
      </div>`;
  }
  return getCustomSvgArtwork(item);
}

// ── TOAST ──
function toast(msg, ic = '✅') {
  const box = document.getElementById('toastBox');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span style="font-size:1rem" aria-hidden="true">${ic}</span><span class="tmsg">${escapeHtml(msg)}</span>`;
  box.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, 2800);
}

// ── NAVIGATION ──
function nav(page) {
  const adminPages = ['admin', 'analytics', 'menu-manage'];
  const isAdm = adminPages.includes(page);

  const custTopbar = document.getElementById('customerTopbar');
  const admWorkspace = document.getElementById('adminWorkspace');

  if (custTopbar) custTopbar.style.display = isAdm ? 'none' : 'block';
  if (admWorkspace) admWorkspace.style.display = isAdm ? 'flex' : 'none';

  document.querySelectorAll('.pg').forEach((p) => p.classList.remove('on'));
  const el = document.getElementById('pg-' + page);
  if (el) el.classList.add('on');

  window.scrollTo(0, 0);
  updateTopbar(page);
  updateAdminNavState(page);

  if (page === 'home') {
    renderHomeMenu(homeMenuCat);
  }
  if (page === 'menu') {
    renderMenu();
  }
  if (page === 'order') {
    clearInterval(orderPollInt);
    renderOrder();
    orderPollInt = setInterval(renderOrder, 5000);
  } else {
    clearInterval(orderPollInt);
    orderPollInt = null;
  }

  if (page === 'admin') {
    clearInterval(adminInt);
    renderAdmin();
    adminInt = setInterval(renderAdmin, 5000);
  } else {
    clearInterval(adminInt);
    adminInt = null;
  }

  if (page === 'analytics') {
    setTimeout(drawCharts, 100);
  }

  if (page === 'menu-manage') {
    syncGlobalMenu(getMenuItems());
    renderMenuManage();
  }
}

function updateAdminNavState(page) {
  const map = {
    'admin': { id: 'admNavAdmin', label: 'Kitchen / Orders Dashboard' },
    'menu-manage': { id: 'admNavMenu', label: 'Kitchen / Menu Management' },
    'analytics': { id: 'admNavAnalytics', label: 'Kitchen / AI Analytics' },
  };
  document.querySelectorAll('.adm-nav-item').forEach((b) => b.classList.remove('active'));
  const meta = map[page];
  if (meta) {
    const btn = document.getElementById(meta.id);
    if (btn) btn.classList.add('active');
    const bc = document.getElementById('admBreadcrumb');
    if (bc) bc.textContent = meta.label;
  }
}

function updateTopbar(page) {
  const r = document.getElementById('topR');
  if (!r) return;
  if (['menu', 'payment'].includes(page) && user) {
    r.innerHTML = `
      <button type="button" class="cart-trigger" onclick="openCart()">
        <span>Cart</span>
        <span class="cart-count-num" id="cartCountBadge">${cartCount()}</span>
      </button>
      <button type="button" class="btn btn-outline btn-sm" onclick="customerOut()">Sign Out</button>`;
  } else if (user) {
    r.innerHTML = `
      <button type="button" class="cart-trigger" onclick="openCart()">
        <span>Cart</span>
        <span class="cart-count-num" id="cartCountBadge">${cartCount()}</span>
      </button>
      <button type="button" class="btn btn-primary btn-sm" onclick="nav('menu')">Menu</button>`;
  } else {
    r.innerHTML = `
      <button type="button" class="btn btn-primary btn-sm" onclick="nav('customer-login')">Order Now</button>`;
  }
}

function toggleMobileNav() {
  const d = document.getElementById('mobileNavDrawer');
  const b = document.getElementById('mobileMenuBtn');
  if (!d) return;
  const open = d.classList.toggle('open');
  if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function closeMobileNav() {
  const d = document.getElementById('mobileNavDrawer');
  const b = document.getElementById('mobileMenuBtn');
  if (d) d.classList.remove('open');
  if (b) b.setAttribute('aria-expanded', 'false');
}

function toggleAdminSidebar(force) {
  const s = document.getElementById('admSidebar');
  const b = document.getElementById('admSidebarBackdrop');
  if (!s || !b) return;
  const open = typeof force === 'boolean' ? force : !s.classList.contains('open');
  s.classList.toggle('open', open);
  b.classList.toggle('open', open);
}

function goMenuOrHome() {
  if (user) {
    nav('menu');
  } else {
    nav('customer-login');
  }
}

function scrollToSection(id) {
  nav('home');
  setTimeout(() => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }, 60);
}

// ── CART LOGIC ──
function cartCount() {
  return cart.reduce((s, i) => s + i.qty, 0);
}

function cartSubtotal() {
  return cart.reduce((s, i) => s + i.item.p * i.qty, 0);
}

async function addToCart(itemId, triggerBtn = null) {
  if (!user) {
    pendingAddItemId = itemId;
    toast('Enter your table details first to order', '🍽️');
    nav('customer-login');
    return;
  }
  const item = MENU.find((m) => m.id === itemId);
  if (!item) return;

  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  const shouldSlow =
    sev === 'safe_chaos' ||
    (sev === 'recovering' && (rehearsalChaosState.latency_ms || 0) >= 600);

  if (shouldSlow && rehearsalBridge) {
    if (pendingCartItemIds.has(itemId)) return;
    pendingCartItemIds.add(itemId);

    const cardEls = Array.from(document.querySelectorAll(`.fcard[data-item-id="${itemId}"]`));
    cardEls.forEach((c) => c.classList.add('is-chaos-shimmer'));
    const cartBodyEl = document.getElementById('cartBody');
    const inDrawer = triggerBtn && cartBodyEl && cartBodyEl.contains(triggerBtn);
    if (inDrawer && cartBodyEl) cartBodyEl.classList.add('is-chaos-shimmer');

    const btn = triggerBtn || document.querySelector(`.fcard[data-item-id="${itemId}"] [data-add-btn="${itemId}"]`);
    const prevBtnHtml = btn ? btn.innerHTML : null;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = inDrawer
        ? '<span class="rehearsal-inline-spinner" aria-hidden="true"></span>'
        : '<span class="rehearsal-inline-spinner" aria-hidden="true"></span> Adding...';
    }

    try {
      await rehearsalBridge.waitForChaosDelay();
    } finally {
      pendingCartItemIds.delete(itemId);
      cardEls.forEach((c) => c.classList.remove('is-chaos-shimmer'));
      if (cartBodyEl) cartBodyEl.classList.remove('is-chaos-shimmer');
      if (btn && prevBtnHtml !== null && document.contains(btn)) {
        btn.disabled = false;
        btn.innerHTML = prevBtnHtml;
      }
    }
  }

  const ex = cart.find((c) => c.item.id === itemId);
  if (ex) ex.qty++;
  else cart.push({ item, qty: 1 });
  toast(`${item.e} ${item.name} added to cart`, '🛒');
  updateCartBadge();
  renderCartDrawer();
  refreshActiveMenuCards();
}

function removeFromCart(itemId) {
  const idx = cart.findIndex((c) => c.item.id === itemId);
  if (idx === -1) return;
  if (cart[idx].qty > 1) cart[idx].qty--;
  else cart.splice(idx, 1);
  updateCartBadge();
  renderCartDrawer();
  refreshActiveMenuCards();
  if (cart.length === 0) {
    const foot = document.getElementById('cartFoot');
    if (foot) foot.style.display = 'none';
  }
}

function updateCartBadge() {
  const count = cartCount();
  const b = document.getElementById('cartCountBadge');
  if (b) b.textContent = count;
  const bc = document.getElementById('bannerCartCount');
  if (bc) bc.textContent = count;
}

function openCart() {
  renderCartDrawer();
  const ov = document.getElementById('cartOverlay');
  const dr = document.getElementById('cartDrawer');
  if (ov) ov.classList.add('on');
  if (dr) dr.style.display = 'flex';
  const lbl = document.getElementById('cartTableLabel');
  if (lbl) lbl.textContent = user ? `Table ${user.table} · ${user.name}` : 'Table —';
}

function closeCart() {
  const ov = document.getElementById('cartOverlay');
  const dr = document.getElementById('cartDrawer');
  if (ov) ov.classList.remove('on');
  if (dr) dr.style.display = 'none';
}

function renderCartDrawer() {
  const body = document.getElementById('cartBody');
  const foot = document.getElementById('cartFoot');
  if (!body || !foot) return;

  if (cart.length === 0) {
    body.innerHTML = `
      <div class="cart-empty">
        <div class="empty-icon-box">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
        </div>
        <div class="empty-title">Your cart is empty</div>
        <p class="empty-desc">Add dishes from the canteen menu to begin.</p>
      </div>`;
    foot.style.display = 'none';
    return;
  }

  foot.style.display = 'block';
  body.innerHTML = '';

  cart.forEach(({ item, qty }) => {
    const key = (item.name || '').toLowerCase().trim();
    const imgUrl = DISH_IMAGES[key];
    const thumbHtml = imgUrl
      ? `<img src="${imgUrl}" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />`
      : `<span>${escapeHtml(item.e)}</span>`;

    const el = document.createElement('div');
    el.className = 'cart-item';
    el.innerHTML = `
      <div class="ci-thumb">${thumbHtml}</div>
      <div class="ci-info">
        <div class="ci-name">${escapeHtml(item.name)}</div>
        <div class="ci-price mono-num">₹${item.p} × ${qty} = <strong>₹${item.p * qty}</strong></div>
      </div>
      <div class="ci-qty">
        <button type="button" class="qty-btn" onclick="removeFromCart(${item.id})" aria-label="Decrease quantity">−</button>
        <div class="qty-num mono-num">${qty}</div>
        <button type="button" class="qty-btn" onclick="addToCart(${item.id}, this)" aria-label="Increase quantity">+</button>
      </div>`;
    body.appendChild(el);
  });

  const sub = cartSubtotal();
  const gst = Math.round(sub * 0.05);
  document.getElementById('cartSubtotal').textContent = '₹' + sub;
  document.getElementById('cartGst').textContent = '₹' + gst;
  document.getElementById('cartTotal').textContent = '₹' + (sub + gst);
}

// ── CHECKOUT & PAYMENT ──
async function goToPayment() {
  if (cart.length === 0) {
    toast('Add items to cart first', '⚠️');
    return;
  }

  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  const shouldSlow =
    sev === 'safe_chaos' ||
    (sev === 'recovering' && (rehearsalChaosState.latency_ms || 0) >= 600);

  if (shouldSlow && rehearsalBridge) {
    if (isCheckoutNavigating) return;
    isCheckoutNavigating = true;
    const proceedBtn = document.getElementById('cartProceedBtn');
    const cartBodyEl = document.getElementById('cartBody');
    const prevHtml = proceedBtn ? proceedBtn.innerHTML : null;
    if (cartBodyEl) cartBodyEl.classList.add('is-chaos-shimmer');
    if (proceedBtn) {
      proceedBtn.disabled = true;
      proceedBtn.innerHTML =
        '<span class="rehearsal-inline-spinner" aria-hidden="true"></span> Loading Checkout (High Latency)...';
    }
    try {
      await rehearsalBridge.waitForChaosDelay();
    } finally {
      isCheckoutNavigating = false;
      if (cartBodyEl) cartBodyEl.classList.remove('is-chaos-shimmer');
      if (proceedBtn && prevHtml !== null) {
        proceedBtn.disabled = false;
        proceedBtn.innerHTML = prevHtml;
      }
    }
  }

  closeCart();
  fillPaySummary();
  nav('payment');
  showPS('ps1');
}

function fillPaySummary() {
  const sub = cartSubtotal();
  const gst = Math.round(sub * 0.05);
  const tot = sub + gst;

  const el = document.getElementById('payItemsList');
  el.innerHTML = '';
  cart.forEach(({ item, qty }) => {
    const r = document.createElement('div');
    r.className = 'detail-row';
    r.innerHTML = `<span>${escapeHtml(item.name)} × ${qty}</span><strong class="mono-num">₹${item.p * qty}</strong>`;
    el.appendChild(r);
  });

  document.getElementById('paySubtotal').textContent = '₹' + sub;
  document.getElementById('payGst').textContent = '₹' + gst;
  document.getElementById('payTotal').textContent = '₹' + tot;
  document.getElementById('qrAmt').textContent = '₹' + tot;
  document.getElementById('upiAmt').textContent = '₹' + tot;
  document.getElementById('codAmt').textContent = '₹' + tot;
  document.getElementById('qrAmtCf').textContent = '₹' + tot;
  document.getElementById('upiAmtCf').textContent = '₹' + tot;

  const link = `upi://pay?pa=${UPI}&pn=NANDHA+CANTEEN&am=${tot}&cu=INR&tn=Canteen+Table-${user ? user.table : 1}`;
  document.getElementById('gpayLink').href = link;
  document.getElementById('gpayUpiLink').href = link;

  ['qrCheck', 'upiCheck'].forEach((id) => {
    const c = document.getElementById(id);
    if (c) c.checked = false;
  });
  ['qrUtrInput', 'upiUtrInput'].forEach((id) => {
    const inp = document.getElementById(id);
    if (inp) inp.value = '';
  });
}

function showPS(id) {
  clearCheckoutChaosErrors();
  document.querySelectorAll('.pstep').forEach((s) => s.classList.remove('on'));
  const target = document.getElementById(id);
  if (target) target.classList.add('on');
  window.scrollTo(0, 0);

  // Sync checkout stepper
  const stepper = document.getElementById('checkoutStepper');
  if (!stepper) return;
  const stepNum = id === 'ps1' ? 1 : id === 'ps4' ? 3 : 2;
  stepper.querySelectorAll('.cs-step').forEach((s) => {
    const n = parseInt(s.dataset.step, 10);
    s.classList.remove('active', 'done');
    if (n < stepNum || (stepNum === 3 && n === 3)) s.classList.add('done');
    else if (n === stepNum) s.classList.add('active');
  });
}

function clearCheckoutChaosErrors() {
  ['rehearsalCheckoutErrQr', 'rehearsalCheckoutErrUpi', 'rehearsalCheckoutErrCod'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.display = 'none';
      el.textContent = '';
    }
  });
}

function showCheckoutChaosError(msg) {
  const visibleStep = document.querySelector('#pg-payment .pstep.on')?.id;
  const map = {
    ps2qr: 'rehearsalCheckoutErrQr',
    ps2upi: 'rehearsalCheckoutErrUpi',
    ps2cod: 'rehearsalCheckoutErrCod',
  };
  const targetId = map[visibleStep] || 'rehearsalCheckoutErrQr';
  const el = document.getElementById(targetId);
  if (el) {
    el.textContent = msg;
    el.style.display = 'block';
  }
}

function syncTopStripOffset() {
  const strip = document.getElementById('rehearsalTopStrip');
  const height = strip ? strip.offsetHeight : 0;
  document.documentElement.style.setProperty('--rehearsal-banner-offset', `${height}px`);
}

function renderRehearsalStatusUI(state, meta = { recoveryActive: false }) {
  rehearsalChaosState = state || { ...OFFLINE_FALLBACK_STATE };
  const recoveryActive = Boolean(meta && meta.recoveryActive);
  const pillMeta = getStatusPillMeta(rehearsalChaosState);
  const bannerMeta = getChaosBannerMeta(rehearsalChaosState, recoveryActive);
  const telemetryMeta = getTelemetryBarMeta(rehearsalChaosState, recoveryActive);

  const cssSeverity =
    pillMeta.severity === 'recovering' ? 'safe_chaos' : pillMeta.severity;
  const telemetryIsRed =
    telemetryMeta.severity === 'risky_chaos' ||
    (telemetryMeta.severity === 'safe_chaos' && telemetryMeta.latencyMs >= 1500);

  ['rehearsalStatusPill', 'admRehearsalStatusPill'].forEach((pillId) => {
    const pill = document.getElementById(pillId);
    if (!pill) return;
    pill.classList.remove('is-healthy', 'is-safe_chaos', 'is-risky_chaos');
    pill.classList.add(`is-${cssSeverity}`);
    const textEl = pill.querySelector('.rehearsal-pill-text');
    if (textEl) textEl.textContent = pillMeta.text;
  });

  const telemetryBar = document.getElementById('rehearsalTelemetryBar');
  const telemetrySpeed = document.getElementById('rehearsalTelemetrySpeed');
  if (telemetryBar) {
    telemetryBar.classList.remove('is-healthy', 'is-safe_chaos', 'is-risky_chaos', 'is-recovered');
    telemetryBar.classList.add(`is-${cssSeverity}`);
    if (telemetryMeta.recovered) telemetryBar.classList.add('is-recovered');
  }
  if (telemetrySpeed) {
    telemetrySpeed.textContent = telemetryMeta.latencyLabel;
    telemetrySpeed.classList.toggle('is-chaos-red', telemetryIsRed);
  }

  const bannerEl = document.getElementById('rehearsalChaosBanner');
  if (bannerEl) {
    if (bannerMeta) {
      const bannerCss =
        bannerMeta.variant === 'recovering' ? 'safe_chaos' : bannerMeta.variant;
      bannerEl.classList.remove('is-safe_chaos', 'is-risky_chaos', 'is-recovered');
      bannerEl.classList.add(`is-${bannerCss}`);
      bannerEl.textContent = bannerMeta.text;
      bannerEl.style.display = 'block';
    } else {
      bannerEl.style.display = 'none';
      bannerEl.textContent = '';
    }
  }

  syncChaosControlPopupState();
  syncTopStripOffset();
  requestAnimationFrame(syncTopStripOffset);

  if (
    !rehearsalChaosState.order_api_down &&
    getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState) !== 'risky_chaos'
  ) {
    clearCheckoutChaosErrors();
  }
}

function syncChaosControlPopupState() {
  const tag = document.getElementById('chaosControlModeTag');
  const burstBtn = document.getElementById('chaosBtnBurst');
  const crashBtn = document.getElementById('chaosBtnCrash');
  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);

  if (tag) {
    tag.classList.remove('is-burst', 'is-crash');
    if (sev === 'safe_chaos') {
      tag.textContent = (rehearsalChaosState.status_label || 'HIGH LOAD').toUpperCase();
      tag.classList.add('is-burst');
    } else if (sev === 'risky_chaos') {
      tag.textContent = 'API DOWN';
      tag.classList.add('is-crash');
    } else if (sev === 'recovering') {
      tag.textContent = `HEALING ${rehearsalChaosState.recovery_stage || 1}/3`;
      tag.classList.add('is-burst');
    } else {
      tag.textContent = 'HEALTHY';
    }
  }
  if (burstBtn) burstBtn.classList.toggle('is-active', sev === 'safe_chaos');
  if (crashBtn) crashBtn.classList.toggle('is-active', sev === 'risky_chaos');
}

function toggleChaosControlPopup(force) {
  const popup = document.getElementById('chaosControlPopup');
  const toggleBtn = document.getElementById('chaosControlToggleBtn');
  if (!popup) return;
  const isOpen = popup.style.display !== 'none';
  const nextOpen = typeof force === 'boolean' ? force : !isOpen;
  popup.style.display = nextOpen ? 'block' : 'none';
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
}

async function triggerChaosControl(action) {
  if (!rehearsalBridge) return;

  const actionMap = {
    burst: 'lunch_rush',
    crash: 'crash_api',
    reset: 'reset_normal',
  };
  const triggerAction = actionMap[action] || action;

  if (triggerAction === 'lunch_rush') {
    toast('Lunch Rush triggered — progressive 12s load ramp started', '🔥');
    await rehearsalBridge.triggerChaos('lunch_rush');
    void sendTelemetry({
      active_orders: 100,
      latency_ms: 850,
      status_code: 200,
      message: 'Lunch rush burst: 100 concurrent student orders',
    });
    return;
  }

  if (triggerAction === 'crash_api') {
    toast('Order API crash triggered — cascading to HTTP 503', '💥');
    await rehearsalBridge.triggerChaos('crash_api');
    void sendTelemetry({
      active_orders: getActiveOrdersCount(),
      latency_ms: 4200,
      status_code: 503,
      message: 'Chaos Control: Order API Crash triggered (HTTP 503)',
    });
    return;
  }

  const prevSev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  toast(
    prevSev === 'healthy'
      ? 'System is already healthy'
      : 'Auto-Heal triggered — 3-stage recovery in progress',
    '🔄'
  );
  await rehearsalBridge.triggerChaos('reset_normal');
  void sendTelemetry({
    active_orders: getActiveOrdersCount(),
    latency_ms: 115,
    status_code: 200,
    message: 'Chaos Control: Auto-Heal / Reset Normal triggered',
  });
}

function isOrderApiUnavailable() {
  return (
    Boolean(rehearsalChaosState.order_api_down) ||
    getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState) === 'risky_chaos'
  );
}

function handleRiskyChaosCheckoutBlock() {
  if (!isOrderApiUnavailable()) {
    return false;
  }
  const errMsg =
    '❌ 503 Service Unavailable: Order API is currently down (circuit breaker open). Please try again after recovery.';
  showCheckoutChaosError(errMsg);
  toast('503 Service Unavailable: Order API is down. Please retry after recovery.', '🚨');
  void sendTelemetry({
    latency_ms: Math.round(rehearsalChaosState.latency_ms || 4200),
    status_code: 503,
    active_orders: getActiveOrdersCount(),
    message: 'Checkout blocked: HTTP 503 Order API unavailable',
  });
  return true;
}

function confirmUPI(checkId) {
  if (handleRiskyChaosCheckoutBlock()) return;

  const cb = document.getElementById(checkId);
  if (!cb || !cb.checked) {
    toast('Please tick the payment confirmation checkbox first', '⚠️');
    return;
  }
  const inputId = checkId === 'qrCheck' ? 'qrUtrInput' : 'upiUtrInput';
  const utrEl = document.getElementById(inputId);
  const txn = utrEl ? utrEl.value.trim() : '';
  if (!txn || txn.length < 6) {
    toast('Enter a valid 6+ character UPI Transaction ID / UTR', '⚠️');
    if (utrEl) utrEl.focus();
    return;
  }
  placeOrder('GPay / UPI', txn.toUpperCase());
}

function placeCOD() {
  if (handleRiskyChaosCheckoutBlock()) return;
  placeOrder('Cash on Delivery', null);
}

async function placeOrder(payMethod, txnId) {
  if (handleRiskyChaosCheckoutBlock()) return;
  if (isPlacingOrder) return;

  isPlacingOrder = true;
  clearCheckoutChaosErrors();
  const checkoutStartedAt = performance.now();
  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  const slowMode =
    sev === 'safe_chaos' ||
    (sev === 'recovering' && (rehearsalChaosState.latency_ms || 0) >= 600);

  showPS('ps3');

  try {
    if (slowMode && rehearsalBridge) {
      await rehearsalBridge.waitForChaosDelay();
    } else {
      const normalDelayMs = payMethod === 'Cash on Delivery' ? 750 : 1400;
      await new Promise((resolve) => setTimeout(resolve, normalDelayMs));
    }

    // Re-check if Order API crashed / returned 503 while verifying
    if (isOrderApiUnavailable()) {
      throw new Error('HTTP 503: Order API overloaded — circuit breaker open');
    }

    if (!user || cart.length === 0) {
      nav('menu');
      return;
    }

    const sub = cartSubtotal();
    const gst = Math.round(sub * 0.05);
    const tot = sub + gst;
    const maxPrep = Math.max(...cart.map((c) => c.item.t));
    const orderId = Date.now();
    const itemsSummary = cart.map((c) => `${c.item.e}${c.item.name}×${c.qty}`).join(', ');
    const orders = getOrders();

    const o = {
      id: orderId,
      items: cart.map((c) => ({ id: c.item.id, name: c.item.name, emoji: c.item.e, price: c.item.p, qty: c.qty })),
      itemsSummary,
      subtotal: sub,
      gst,
      total: tot,
      prepTime: maxPrep,
      tableNumber: user.table,
      customerName: user.name,
      customerPhone: user.phone || '—',
      payMethod,
      txnId,
      status: 'Preparing',
      time: now(),
      paid: payMethod !== 'Cash on Delivery',
    };

    orders.push(o);
    saveOrders(orders);
    localStorage.setItem('nc_last', JSON.stringify(o));

    const measuredLatencyMs = Math.round(performance.now() - checkoutStartedAt);
    const reportedLatencyMs = slowMode
      ? Math.max(measuredLatencyMs, Math.round(rehearsalChaosState.latency_ms || 2450))
      : measuredLatencyMs;

    void sendTelemetry({
      latency_ms: reportedLatencyMs,
      status_code: 200,
      active_orders: getActiveOrdersCount(),
      message: slowMode
        ? `Order #${String(orderId).slice(-6)} completed under high lunch rush load (${reportedLatencyMs}ms)`
        : `Order #${String(orderId).slice(-6)} placed via ${payMethod}`,
    });

    fillBill(o);
    cart = [];
    updateCartBadge();
    showPS('ps4');
    toast(
      payMethod === 'Cash on Delivery'
        ? 'Order placed! Pay cash on delivery'
        : 'Payment verified! Order sent to kitchen',
      '✅'
    );
  } catch (err) {
    // Graceful non-blocking recovery back to payment step if 503 / outage occurs mid-checkout
    showPS('ps1');
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'HTTP 503 Service Unavailable — Order could not be completed';
    toast(`Order failed (${msg}). Please retry after recovery.`, '🚨');
    void sendTelemetry({
      latency_ms: Math.round(rehearsalChaosState.latency_ms || 4200),
      status_code: 503,
      active_orders: getActiveOrdersCount(),
      message: `Checkout failed gracefully: ${msg}`,
    });
  } finally {
    isPlacingOrder = false;
  }
}

function fillBill(o) {
  document.getElementById('billTitle').textContent =
    o.payMethod === 'Cash on Delivery' ? 'Order Confirmed!' : 'Payment Successful!';
  document.getElementById('billId').textContent = '#' + String(o.id).slice(-6);

  const el = document.getElementById('billItems');
  el.innerHTML = '';
  o.items.forEach((item) => {
    const r = document.createElement('div');
    r.className = 'bill-item';
    r.innerHTML = `
      <div>
        <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(item.name)}</div>
        <div style="font-size:0.75rem;color:var(--ink-3);">Qty ${item.qty} serving</div>
      </div>
      <div class="mono-num" style="font-weight:700;">₹${item.price * item.qty}</div>`;
    el.appendChild(r);
  });

  document.getElementById('bSubtotal').textContent = '₹' + o.subtotal;
  document.getElementById('bGst').textContent = '₹' + o.gst;
  document.getElementById('bTotal').textContent = '₹' + o.total;
  document.getElementById('bName').textContent = o.customerName;
  document.getElementById('bPhone').textContent = o.customerPhone || '—';
  document.getElementById('bTable').textContent = 'Table ' + o.tableNumber;
  document.getElementById('bPay').textContent = o.payMethod;
  document.getElementById('bEst').textContent = o.prepTime + ' minutes';

  const txnRow = document.getElementById('bTxnRow');
  const txnEl = document.getElementById('bTxn');
  if (o.txnId) {
    if (txnEl) txnEl.textContent = o.txnId;
    if (txnRow) txnRow.style.display = 'flex';
  } else if (txnRow) {
    txnRow.style.display = 'none';
  }

  const qr = document.getElementById('quickRow');
  if (qr) {
    qr.innerHTML = '';
    MENU.slice(0, 5).forEach((item) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quick-chip-btn';
      b.innerHTML = `${escapeHtml(item.name)} <span class="mono-num" style="color:var(--accent);">₹${item.p}</span>`;
      b.onclick = () => {
        addToCart(item.id);
        nav('menu');
      };
      qr.appendChild(b);
    });
  }
}

function addMore() {
  nav('menu');
}

function copyUPI() {
  navigator.clipboard
    .writeText(UPI)
    .then(() => toast('UPI ID copied to clipboard', '📋'))
    .catch(() => toast(UPI, '📋'));
}

// ── CUSTOMER LOGIN ──
function doLogin() {
  const name = document.getElementById('stName').value.trim();
  const phone = document.getElementById('stPhone').value.trim();
  const table = parseInt(document.getElementById('stTable').value, 10) || 0;
  const errEl = document.getElementById('custLoginErr');

  const showErr = (msg) => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.style.display = 'block';
    }
    toast(msg, '⚠️');
  };

  if (!name) return showErr('Please enter your name.');
  if (!/^\d{10}$/.test(phone)) return showErr('Please enter a valid 10-digit mobile number.');
  if (table < 1 || table > 50) return showErr('Table number must be between 1 and 50.');

  if (errEl) errEl.style.display = 'none';
  user = { name, phone, table };

  if (pendingAddItemId) {
    const idToAdd = pendingAddItemId;
    pendingAddItemId = null;
    toast(`Welcome, ${name}! Added item for Table ${table}`, '✅');
    nav('menu');
    addToCart(idToAdd);
  } else {
    toast(`Welcome, ${name}! Table ${table} active`, '✅');
    setTimeout(() => nav('menu'), 250);
  }
}

function customerOut() {
  user = null;
  cart = [];
  updateCartBadge();
  nav('home');
  toast('Signed out of table session', '👋');
}

// ── ADMIN LOGIN ──
function doAdminLogin() {
  const u = document.getElementById('adUser').value.trim();
  const p = document.getElementById('adPass').value;
  const errEl = document.getElementById('adminLoginErr');

  if (u !== ADMIN_U || p !== ADMIN_P) {
    if (errEl) {
      errEl.textContent = 'Invalid username or password. Default: admin / 1234';
      errEl.style.display = 'block';
    }
    toast('Invalid admin credentials', '❌');
    return;
  }
  if (errEl) errEl.style.display = 'none';
  localStorage.setItem('nc_admin', '1');
  toast('Signed in to Kitchen Console', '✅');
  setTimeout(() => nav('admin'), 250);
}

function adminOut() {
  localStorage.removeItem('nc_admin');
  clearInterval(adminInt);
  nav('home');
  toast('Signed out of Admin Console', '👋');
}

// ── ORDER TRACKING (Live sync with admin updates) ──
function renderOrder() {
  const el = document.getElementById('orderContent');
  if (!el) return;

  const last = JSON.parse(localStorage.getItem('nc_last') || 'null');
  if (!last) {
    el.innerHTML = `
      <div class="surface-card empty-state-card">
        <div class="empty-icon-box">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>
        </div>
        <h2 class="empty-title">No Recent Order</h2>
        <p class="empty-desc">Place an order from the menu to track live kitchen progress here.</p>
        <button type="button" class="btn btn-primary btn-sm" onclick="goMenuOrHome()">Browse Menu</button>
      </div>`;
    return;
  }

  // Pull live status from orders list if present
  const liveOrder = getOrders().find((x) => x.id === last.id) || last;
  const status = liveOrder.status || 'Preparing';

  const step1State = status === 'Preparing' ? 'active' : 'done';
  const step2State = status === 'Ready' ? 'active' : status === 'Delivered' ? 'done' : '';
  const step3State = status === 'Delivered' ? 'done' : '';

  const badgeClass =
    status === 'Preparing'
      ? 'status-preparing'
      : status === 'Ready'
      ? 'status-ready'
      : 'status-delivered';

  const headline =
    status === 'Delivered'
      ? 'Order Delivered'
      : status === 'Ready'
      ? 'Ready for Serving'
      : 'Preparing Your Order';

  const subline =
    status === 'Delivered'
      ? `Served to Table ${liveOrder.tableNumber}. Enjoy your meal!`
      : status === 'Ready'
      ? `Your dishes are plated and heading to Table ${liveOrder.tableNumber}.`
      : `Kitchen is preparing your order. Est. ${liveOrder.prepTime} minutes.`;

  const itemsHtml = liveOrder.items
    .map(
      (i) => `
      <div class="detail-row">
        <span>${escapeHtml(i.name)} × ${i.qty}</span>
        <strong class="mono-num">₹${i.price * i.qty}</strong>
      </div>`
    )
    .join('');

  el.innerHTML = `
    <div class="tracker-head">
      <p class="section-kicker">Live Order Tracker</p>
      <h1 class="tracker-title">${headline}</h1>
      <p class="tracker-sub">${subline}</p>
    </div>

    <div class="surface-card timeline-card">
      <div class="timeline-steps">
        <div class="tl-step ${step1State}">
          <div class="tl-step-num mono-num">01 · ${status === 'Preparing' ? 'In Progress' : 'Done'}</div>
          <div class="tl-step-title">Preparing</div>
          <div class="tl-step-desc">Kitchen received ticket &amp; cooking fresh</div>
        </div>
        <div class="tl-step ${step2State}">
          <div class="tl-step-num mono-num">02 · ${status === 'Ready' ? 'Now' : status === 'Delivered' ? 'Done' : 'Pending'}</div>
          <div class="tl-step-title">Ready</div>
          <div class="tl-step-desc">Plated and assigned for table delivery</div>
        </div>
        <div class="tl-step ${step3State}">
          <div class="tl-step-num mono-num">03 · ${status === 'Delivered' ? 'Completed' : 'Pending'}</div>
          <div class="tl-step-title">Delivered</div>
          <div class="tl-step-desc">Served at Table ${liveOrder.tableNumber}</div>
        </div>
      </div>
    </div>

    <div class="surface-card">
      <div class="surface-card-head">
        <span>Order Details</span>
        <span class="status-badge ${badgeClass}">${escapeHtml(status)}</span>
      </div>
      <div class="detail-row"><span>Order ID</span><code class="mono-code">#${String(liveOrder.id).slice(-6)}</code></div>
      ${itemsHtml}
      <div class="detail-row"><span>Total Amount</span><strong class="mono-num" style="color:var(--accent);">₹${liveOrder.total}</strong></div>
      <div class="detail-row"><span>Table</span><strong>Table ${liveOrder.tableNumber}</strong></div>
      <div class="detail-row"><span>Payment</span><strong>${escapeHtml(liveOrder.payMethod)}</strong></div>
      <div class="detail-row"><span>Est. Prep Time</span><strong class="accent-green mono-num">${liveOrder.prepTime} min</strong></div>
    </div>

    <div class="receipt-actions" style="margin-top:20px;">
      <button type="button" class="btn btn-primary" onclick="goMenuOrHome()">+ Order More</button>
      <button type="button" class="btn btn-outline" onclick="renderOrder()">Refresh Status</button>
    </div>`;
}

// ── ADMIN DASHBOARD ──
function filterAdminOrders(btn, status) {
  document.querySelectorAll('#adminStatusFilter .adm-filter-btn').forEach((b) => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  adminStatusFilterVal = status;
  renderAdmin();
}

function renderAdmin() {
  const orders = getOrders();
  const prep = orders.filter((o) => o.status === 'Preparing').length;
  const ready = orders.filter((o) => o.status === 'Ready').length;
  const done = orders.filter((o) => o.status === 'Delivered').length;
  const rev = orders.reduce((s, o) => s + (o.total || o.price || 0), 0);

  if (!document.getElementById('kT')) return;

  document.getElementById('kT').textContent = orders.length;
  document.getElementById('kP').textContent = prep;
  document.getElementById('kR').textContent = ready;
  document.getElementById('kD').textContent = done;
  document.getElementById('kV').textContent = '₹' + rev;
  document.getElementById('oCount').textContent = `${orders.length} total`;

  const avgPrepEl = document.getElementById('kAvgPrep');
  if (avgPrepEl) {
    if (orders.length > 0) {
      const avg = (orders.reduce((s, o) => s + (o.prepTime || 4), 0) / orders.length).toFixed(1);
      avgPrepEl.textContent = `${avg} min`;
    } else {
      avgPrepEl.textContent = '4.2 min';
    }
  }

  const lb = document.getElementById('liveBadge');
  if (lb) lb.textContent = `${prep + ready} Active`;

  renderAdminRevenueChart(orders);

  const tbody = document.getElementById('adminBody');
  if (!tbody) return;

  const filtered =
    adminStatusFilterVal === 'All'
      ? orders
      : orders.filter((o) => o.status === adminStatusFilterVal);

  if (!filtered.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center;padding:36px 16px;color:var(--dark-ink-2);">
          <div style="font-weight:700;color:#fff;margin-bottom:4px;">No orders in queue</div>
          <div style="font-size:0.82rem;">Place a customer order or trigger a simulated order below.</div>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = '';
  [...filtered].reverse().forEach((o) => {
    const bc =
      o.status === 'Preparing'
        ? 'status-preparing'
        : o.status === 'Ready'
        ? 'status-ready'
        : 'status-delivered';

    const action =
      o.status === 'Preparing'
        ? `<button type="button" class="btn btn-success btn-sm" onclick="setStatus(${o.id}, 'Ready')">Mark Ready</button>`
        : o.status === 'Ready'
        ? `<button type="button" class="btn btn-primary btn-sm" onclick="setStatus(${o.id}, 'Delivered')">Mark Delivered</button>`
        : `<span style="color:var(--dark-ink-3);font-size:0.78rem;font-weight:600;">Completed</span>`;

    const payText =
      o.payMethod === 'Cash on Delivery'
        ? '<span style="color:#FBBF24;font-weight:600;">Cash on Delivery</span>'
        : '<span style="color:#38BDF8;font-weight:600;">GPay / UPI Paid</span>';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><code class="mono-code">#${String(o.id).slice(-5)}</code></td>
      <td>
        <div style="font-weight:700;">${escapeHtml(o.customerName || o.studentName || '—')}</div>
        <div style="font-size:0.74rem;color:var(--dark-ink-3);">${escapeHtml(o.customerPhone || '—')}</div>
      </td>
      <td style="max-width:200px;font-size:0.82rem;">${escapeHtml(o.itemsSummary || (o.itemEmoji || '') + ' ' + (o.itemName || '—'))}</td>
      <td><span class="adm-table-tag mono-num">T-${o.tableNumber}</span></td>
      <td class="num-col mono-num" style="font-weight:700;">₹${o.total || o.price || 0}</td>
      <td>${payText}</td>
      <td class="mono-num" style="color:var(--dark-ink-2);">${escapeHtml(o.time)}</td>
      <td><span class="status-badge ${bc}">${escapeHtml(o.status)}</span></td>
      <td class="num-col">${action}</td>`;
    tbody.appendChild(tr);
  });
}

function renderAdminRevenueChart(orders) {
  const canvas = document.getElementById('adminRevChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const baseLabels = ['9AM', '10AM', '11AM', '12PM', '1PM', '2PM', 'Live'];
  const liveRev = orders.reduce((s, o) => s + (o.total || o.price || 0), 0);
  const dataVals = [420, 680, 950, 1840, 2450, 1320, liveRev];

  if (adminRevChartInstance) {
    adminRevChartInstance.data.datasets[0].data = dataVals;
    adminRevChartInstance.update('none');
    return;
  }

  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 200);
  grad.addColorStop(0, 'rgba(249, 115, 22, 0.35)');
  grad.addColorStop(1, 'rgba(249, 115, 22, 0.0)');

  adminRevChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: baseLabels,
      datasets: [
        {
          label: 'Revenue (₹)',
          data: dataVals,
          borderColor: '#F97316',
          backgroundColor: grad,
          borderWidth: 2,
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#F97316',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c) => ` ₹${c.raw}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: '#71717A', font: { family: "'JetBrains Mono', monospace", size: 11 } },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
        y: {
          ticks: {
            color: '#71717A',
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            callback: (v) => '₹' + v,
          },
          grid: { color: 'rgba(255,255,255,0.04)' },
        },
      },
    },
  });
}

function setStatus(id, s) {
  const orders = getOrders();
  const o = orders.find((x) => x.id === id);
  if (o) {
    o.status = s;
    saveOrders(orders);
    toast(`Table ${o.tableNumber} marked as ${s}`, s === 'Ready' ? '✅' : '📦');
    renderAdmin();
  }
}

function clearAll() {
  localStorage.removeItem(SK);
  localStorage.removeItem('nc_last');
  renderAdmin();
  toast('All orders cleared', '🗑️');
}

function forceRefresh() {
  renderAdmin();
  toast('Order queue refreshed', '🔄');
}

async function simulateLunchBurst() {
  const btn = document.getElementById('simulateBurstBtn');
  if (btn) btn.disabled = true;
  try {
    await sendTelemetry({
      active_orders: 120,
      latency_ms: 1950,
      status_code: 200,
      message: 'Lunch rush burst: 100 concurrent student orders',
    });
    toast('Burst traffic sent to REHEARSAL AI Monitor', '⚡');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ── DEMO ORDER SIMULATOR ──
function initDemoButtons() {
  const D = [
    { name: 'Dosa', e: '🥞', p: 40, t: 5, table: 3, cust: 'Arjun' },
    { name: 'Meals', e: '🍽️', p: 80, t: 8, table: 5, cust: 'Priya' },
    { name: 'Tea', e: '☕', p: 10, t: 3, table: 7, cust: 'Karthik' },
    { name: 'Idly + Tea', e: '🍚', p: 30, t: 4, table: 2, cust: 'Divya' },
    { name: 'Coffee + Samosa', e: '☕', p: 30, t: 4, table: 9, cust: 'Rahul' },
  ];
  const wrap = document.getElementById('demoBtns');
  if (!wrap) return;
  wrap.innerHTML = '';
  D.forEach((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'demo-b';
    b.innerHTML = `+ ${escapeHtml(d.name)} <span class="mono-num" style="color:var(--dark-ink-2);">T-${d.table}</span>`;
    b.onclick = () => {
      const gst = Math.round(d.p * 0.05);
      const orders = getOrders();
      orders.push({
        id: Date.now(),
        items: [{ name: d.name, emoji: d.e, price: d.p, qty: 1 }],
        itemsSummary: `${d.e}${d.name}×1`,
        subtotal: d.p,
        gst,
        total: d.p + gst,
        prepTime: d.t,
        tableNumber: d.table,
        customerName: d.cust,
        customerPhone: '9876543210',
        payMethod: 'GPay / UPI',
        status: 'Preparing',
        time: now(),
        paid: true,
      });
      saveOrders(orders);
      toast(`Simulated order: ${d.name} (Table ${d.table})`, '📥');
      renderAdmin();
    };
    wrap.appendChild(b);
  });
}

// ── MENU RENDERING (HOME + CUSTOMER MENU) ──
function renderMenuSkeletonLoading(grid, statusText) {
  if (!grid) return;
  const skeletons = Array.from({ length: 6 })
    .map(
      () => `
      <div class="rehearsal-skeleton-card" aria-hidden="true">
        <div class="rehearsal-shimmer-block rehearsal-skeleton-media"></div>
        <div class="rehearsal-skeleton-body">
          <div class="rehearsal-shimmer-block rehearsal-skeleton-line w-40"></div>
          <div class="rehearsal-shimmer-block rehearsal-skeleton-line w-70"></div>
          <div class="rehearsal-shimmer-block rehearsal-skeleton-line w-90"></div>
        </div>
      </div>`
    )
    .join('');

  grid.innerHTML = `
    <div class="rehearsal-chaos-loading-bar" role="status" aria-live="polite">
      <span class="rehearsal-inline-spinner" aria-hidden="true"></span>
      <span>${escapeHtml(statusText)}</span>
    </div>
    ${skeletons}`;
}

function buildFoodCard(item) {
  const inCart = cart.find((c) => c.item.id === item.id);
  const qty = inCart ? inCart.qty : 0;

  const actionHtml =
    qty > 0
      ? `
      <div class="card-qty-ctrl">
        <button type="button" class="card-qty-btn" onclick="removeFromCart(${item.id})" aria-label="Decrease ${escapeHtml(item.name)}">−</button>
        <span class="mono-num" style="font-size:0.85rem;font-weight:700;min-width:16px;text-align:center;">${qty}</span>
        <button type="button" class="card-qty-btn" data-add-btn="${item.id}" onclick="addToCart(${item.id}, this)" aria-label="Increase ${escapeHtml(item.name)}">+</button>
      </div>`
      : `<button type="button" class="btn btn-primary btn-sm" data-add-btn="${item.id}" onclick="addToCart(${item.id}, this)">+ Add</button>`;

  const c = document.createElement('article');
  c.className = 'fcard';
  c.dataset.itemId = String(item.id);
  c.innerHTML = `
    <div class="fmedia">${getDishMediaMarkup(item)}</div>
    <div class="fbod">
      <div class="fmeta">
        <span>Veg</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(item.cat)}</span>
        <span aria-hidden="true">·</span>
        <span class="mono-num">${item.t} min</span>
        ${item.hot ? '<span aria-hidden="true">·</span><span class="fmeta-pop">Popular</span>' : ''}
      </div>
      <h3 class="fnm">${escapeHtml(item.name)}</h3>
      <p class="fds">${escapeHtml(item.d)}</p>
      <div class="fft">
        <div class="fpr">₹${item.p} <small>/serving</small></div>
        ${actionHtml}
      </div>
    </div>`;
  return c;
}

function renderHomeMenu(cat = homeMenuCat) {
  homeMenuCat = cat;
  const grid = document.getElementById('homeMenuGrid');
  if (!grid) return;
  const items = cat === 'All' ? MENU : MENU.filter((i) => i.cat === cat);
  grid.innerHTML = '';
  items.forEach((item) => grid.appendChild(buildFoodCard(item)));
}

function renderMenu() {
  if (!user) {
    nav('customer-login');
    return;
  }
  document.getElementById('menuWelcome').textContent = `Welcome, ${user.name}`;
  document.getElementById('menuTableMsg').textContent = `Table ${user.table} · Canteen Hours: 7AM–7PM`;
  updateCartBadge();
  renderMenuGrid(currentMenuCat);
}

function renderMenuGrid(cat) {
  currentMenuCat = cat;
  const grid = document.getElementById('menuGrid');
  if (!grid) return;
  const searchEl = document.getElementById('menuSearchInput');
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';

  let items = cat === 'All' ? MENU : MENU.filter((i) => i.cat === cat);
  if (q) {
    items = items.filter(
      (i) => i.name.toLowerCase().includes(q) || i.d.toLowerCase().includes(q) || i.cat.toLowerCase().includes(q)
    );
  }

  grid.innerHTML = '';
  if (!items.length) {
    grid.innerHTML = `
      <div class="surface-card empty-state-card" style="grid-column:1 / -1;">
        <h3 class="empty-title">No matching dishes</h3>
        <p class="empty-desc">Try another category or clear your search query.</p>
        <button type="button" class="btn btn-outline btn-sm" onclick="resetMenuFilters()">Show All Items</button>
      </div>`;
    return;
  }
  items.forEach((item) => grid.appendChild(buildFoodCard(item)));
}

function resetMenuFilters() {
  const searchEl = document.getElementById('menuSearchInput');
  if (searchEl) searchEl.value = '';
  document.querySelectorAll('#catRow .cat-tab').forEach((x) => x.classList.remove('on'));
  const allBtn = document.querySelector('#catRow .cat-tab[data-cat="All"]');
  if (allBtn) allBtn.classList.add('on');
  renderMenuGrid('All');
}

function handleMenuSearch() {
  renderMenuGrid(currentMenuCat);
}

function refreshActiveMenuCards() {
  const menuPg = document.getElementById('pg-menu');
  const homePg = document.getElementById('pg-home');
  if (menuPg && menuPg.classList.contains('on')) renderMenuGrid(currentMenuCat);
  if (homePg && homePg.classList.contains('on')) renderHomeMenu(homeMenuCat);
}

// ── ANALYTICS CHARTS ──
function drawCharts() {
  if (chartsOk || typeof Chart === 'undefined') return;
  chartsOk = true;

  const CO = {
    plugins: {
      legend: {
        labels: { color: '#A1A1AA', font: { family: "'Manrope', sans-serif", size: 12 } },
      },
    },
    scales: {
      x: {
        ticks: { color: '#71717A', font: { family: "'JetBrains Mono', monospace", size: 11 } },
        grid: { color: 'rgba(255,255,255,0.05)' },
      },
      y: {
        ticks: { color: '#71717A', font: { family: "'JetBrains Mono', monospace", size: 11 } },
        grid: { color: 'rgba(255,255,255,0.05)' },
      },
    },
  };

  new Chart(document.getElementById('pieChart'), {
    type: 'doughnut',
    data: {
      labels: DEMAND.labels,
      datasets: [
        {
          data: DEMAND.pct,
          backgroundColor: DEMAND.colors.map((c) => c + 'CC'),
          borderColor: '#14171D',
          borderWidth: 2,
          hoverOffset: 8,
        },
      ],
    },
    options: {
      responsive: true,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'right',
          labels: { color: '#A1A1AA', padding: 14, font: { family: "'Manrope', sans-serif", size: 12 } },
        },
        tooltip: {
          callbacks: { label: (c) => ` ${c.label}: ${c.raw}%` },
        },
      },
    },
  });

  const bc = document.getElementById('barChart').getContext('2d');
  const g = bc.createLinearGradient(0, 0, 0, 240);
  g.addColorStop(0, 'rgba(249, 115, 22, 0.85)');
  g.addColorStop(1, 'rgba(249, 115, 22, 0.1)');

  new Chart(bc, {
    type: 'bar',
    data: {
      labels: ['7AM', '8AM', '9AM', '10AM', '11AM', '12PM', '1PM', '2PM', '3PM', '4PM', '5PM'],
      datasets: [
        {
          label: 'Orders',
          data: [12, 28, 35, 20, 15, 55, 80, 45, 18, 25, 30],
          backgroundColor: g,
          borderColor: '#F97316',
          borderWidth: 1,
          borderRadius: 6,
        },
      ],
    },
    options: { responsive: true, ...CO },
  });

  new Chart(document.getElementById('lineChart'), {
    type: 'line',
    data: {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      datasets: [
        {
          label: 'Dosa',
          data: [45, 52, 48, 60, 55, 30],
          borderColor: '#F97316',
          backgroundColor: 'rgba(249, 115, 22, 0.08)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#F97316',
        },
        {
          label: 'Meals',
          data: [30, 38, 42, 35, 40, 20],
          borderColor: '#16A34A',
          backgroundColor: 'rgba(22, 163, 74, 0.08)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#16A34A',
        },
        {
          label: 'Tea',
          data: [80, 75, 90, 70, 85, 50],
          borderColor: '#38BDF8',
          backgroundColor: 'rgba(56, 189, 248, 0.08)',
          fill: true,
          tension: 0.35,
          pointRadius: 4,
          pointBackgroundColor: '#38BDF8',
        },
      ],
    },
    options: { responsive: true, ...CO },
  });

  const list = document.getElementById('insList');
  if (list) {
    list.innerHTML = '';
    DEMAND.labels.forEach((name, i) => {
      const el = document.createElement('div');
      el.className = 'ins-row';
      el.innerHTML = `
        <div class="ins-row-top">
          <strong>${escapeHtml(name)}</strong>
          <span class="mono-num" style="font-weight:700;color:${DEMAND.colors[i]};">${DEMAND.pct[i]}%</span>
        </div>
        <div class="ins-bar-track">
          <div class="ins-bar-fill" style="background:${DEMAND.colors[i]};" data-w="${DEMAND.pct[i] * 2.4}%"></div>
        </div>`;
      list.appendChild(el);
    });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.querySelectorAll('[data-w]').forEach((b) => {
          b.style.width = b.dataset.w;
        });
      })
    );
  }
}

// ── MENU MANAGEMENT (ADMIN) ──
function renderMenuManage() {
  const items = getMenuItems();
  const grid = document.getElementById('mmGrid');
  if (!grid) return;

  const filtered = mmCurrentCat === 'All' ? items : items.filter((i) => i.cat === mmCurrentCat);
  grid.innerHTML = '';

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="adm-panel" style="grid-column:1 / -1;padding:42px 24px;text-align:center;">
        <div style="font-weight:700;color:#fff;margin-bottom:6px;">No dishes in this category</div>
        <div style="font-size:0.84rem;color:var(--dark-ink-2);margin-bottom:16px;">Add a new item to publish it on the menu.</div>
        <button type="button" class="btn btn-primary btn-sm" onclick="openAddItemModal()">+ Add Item</button>
      </div>`;
    return;
  }

  filtered.forEach((item) => {
    const c = document.createElement('div');
    c.className = 'adm-menu-card';
    c.innerHTML = `
      <div class="adm-menu-media">${getDishMediaMarkup(item)}</div>
      <div class="adm-menu-body">
        <div class="adm-menu-meta">
          ${escapeHtml(item.cat)} · <span class="mono-num">${item.t} min</span>${item.hot ? ' · <span style="color:var(--accent-bright);">Popular</span>' : ''}
        </div>
        <div class="adm-menu-title">${escapeHtml(item.name)}</div>
        <div class="adm-menu-desc">${escapeHtml(item.d)}</div>
        <div class="adm-menu-foot">
          <div class="mono-num" style="font-size:1.1rem;font-weight:700;color:#fff;">₹${item.p}</div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-ghost-dark btn-sm" onclick="openEditItemModal(${item.id})">Edit</button>
            <button type="button" class="btn btn-danger-ghost btn-sm" onclick="openDelModal(${item.id}, '${escapeHtml(item.e)}')">Delete</button>
          </div>
        </div>
      </div>`;
    grid.appendChild(c);
  });
}

function mmFilter(btn, cat) {
  document.querySelectorAll('#mmCatRow .adm-filter-btn').forEach((b) => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  mmCurrentCat = cat;
  renderMenuManage();
}

function openAddItemModal() {
  document.getElementById('modalTitle').textContent = 'Add New Food Item';
  document.getElementById('saveItemBtn').textContent = 'Add Item';
  document.getElementById('editItemId').value = '';
  document.getElementById('iiName').value = '';
  document.getElementById('iiEmoji').value = '';
  document.getElementById('iiDesc').value = '';
  document.getElementById('iiPrice').value = '';
  document.getElementById('iiTime').value = '';
  document.getElementById('iiCat').value = 'Breakfast';
  document.getElementById('iiHot').checked = false;
  document.getElementById('emojiPreview').textContent = '🍽️';
  document.getElementById('mmOverlay').style.display = 'flex';
  setTimeout(() => document.getElementById('iiName').focus(), 60);
}

function openEditItemModal(id) {
  const items = getMenuItems();
  const item = items.find((i) => i.id === id);
  if (!item) return;
  document.getElementById('modalTitle').textContent = 'Edit Food Item';
  document.getElementById('saveItemBtn').textContent = 'Save Changes';
  document.getElementById('editItemId').value = id;
  document.getElementById('iiName').value = item.name;
  document.getElementById('iiEmoji').value = item.e;
  document.getElementById('iiDesc').value = item.d;
  document.getElementById('iiPrice').value = item.p;
  document.getElementById('iiTime').value = item.t;
  document.getElementById('iiCat').value = item.cat;
  document.getElementById('iiHot').checked = !!item.hot;
  document.getElementById('emojiPreview').textContent = item.e || '🍽️';
  document.getElementById('mmOverlay').style.display = 'flex';
}

function closeItemModal() {
  document.getElementById('mmOverlay').style.display = 'none';
}

function saveItem() {
  const name = document.getElementById('iiName').value.trim();
  const emoji = document.getElementById('iiEmoji').value.trim() || '🍽️';
  const desc = document.getElementById('iiDesc').value.trim();
  const price = parseInt(document.getElementById('iiPrice').value, 10) || 0;
  const time = parseInt(document.getElementById('iiTime').value, 10) || 0;
  const cat = document.getElementById('iiCat').value;
  const hot = document.getElementById('iiHot').checked;
  const editId = document.getElementById('editItemId').value;

  if (!name) return toast('Enter an item name', '⚠️');
  if (!desc) return toast('Enter a short description', '⚠️');
  if (price < 1) return toast('Enter a valid price (₹1+)', '⚠️');
  if (time < 1) return toast('Enter preparation time (minutes)', '⚠️');

  const items = getMenuItems();
  if (editId) {
    const idx = items.findIndex((i) => i.id === parseInt(editId, 10));
    if (idx > -1) {
      items[idx] = { ...items[idx], name, e: emoji, d: desc, p: price, t: time, cat, hot };
      saveMenuItems(items);
      syncGlobalMenu(items);
      toast(`${name} updated`, '✅');
    }
  } else {
    const newId = Math.max(0, ...items.map((i) => i.id)) + 1;
    items.push({ id: newId, name, e: emoji, d: desc, p: price, cat, t: time, hot });
    saveMenuItems(items);
    syncGlobalMenu(items);
    toast(`${name} added to menu`, '✅');
  }

  closeItemModal();
  renderMenuManage();
}

function openDelModal(id, emoji) {
  pendingDeleteId = id;
  document.getElementById('delEmoji').textContent = emoji || '🗑️';
  document.getElementById('delOverlay').style.display = 'flex';
  document.getElementById('delModal').style.display = 'block';
}

function closeDelModal() {
  pendingDeleteId = null;
  document.getElementById('delOverlay').style.display = 'none';
  document.getElementById('delModal').style.display = 'none';
}

function confirmDelete() {
  if (!pendingDeleteId) return;
  const items = getMenuItems();
  const item = items.find((i) => i.id === pendingDeleteId);
  const filtered = items.filter((i) => i.id !== pendingDeleteId);
  saveMenuItems(filtered);
  syncGlobalMenu(filtered);
  closeDelModal();
  renderMenuManage();
  toast(`${item ? item.name : 'Item'} removed from menu`, '🗑️');
}

// ── EVENT WIRING & INITIALIZATION ──
document.getElementById('catRow')?.addEventListener('click', async (e) => {
  const b = e.target.closest('.cat-tab');
  if (!b) return;
  document.querySelectorAll('#catRow .cat-tab').forEach((x) => x.classList.remove('on'));
  b.classList.add('on');
  const cat = b.dataset.cat;
  const token = ++menuCatSwitchToken;
  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  const shouldSlow =
    sev === 'safe_chaos' ||
    (sev === 'recovering' && (rehearsalChaosState.latency_ms || 0) >= 600);
  if (shouldSlow && rehearsalBridge) {
    const ms = Math.round(rehearsalChaosState.latency_ms || 2450);
    renderMenuSkeletonLoading(
      document.getElementById('menuGrid'),
      `🐢 High Latency (${ms.toLocaleString('en-US')}ms) — Loading category dishes...`
    );
    await rehearsalBridge.waitForChaosDelay();
    if (token !== menuCatSwitchToken) return;
  }
  renderMenuGrid(cat);
});

document.getElementById('homeCatRow')?.addEventListener('click', async (e) => {
  const b = e.target.closest('.cat-tab');
  if (!b) return;
  document.querySelectorAll('#homeCatRow .cat-tab').forEach((x) => x.classList.remove('on'));
  b.classList.add('on');
  const cat = b.dataset.cat;
  const token = ++homeCatSwitchToken;
  const sev = getChaosSeverity(rehearsalChaosState.mode, rehearsalChaosState);
  const shouldSlow =
    sev === 'safe_chaos' ||
    (sev === 'recovering' && (rehearsalChaosState.latency_ms || 0) >= 600);
  if (shouldSlow && rehearsalBridge) {
    const ms = Math.round(rehearsalChaosState.latency_ms || 2450);
    renderMenuSkeletonLoading(
      document.getElementById('homeMenuGrid'),
      `🐢 High Latency (${ms.toLocaleString('en-US')}ms) — Loading category dishes...`
    );
    await rehearsalBridge.waitForChaosDelay();
    if (token !== homeCatSwitchToken) return;
  }
  renderHomeMenu(cat);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeCart();
    closeItemModal();
    closeDelModal();
    toggleChaosControlPopup(false);
  }
  if (e.key !== 'Enter') return;
  const active = document.querySelector('.pg.on');
  if (!active) return;
  if (active.id === 'pg-customer-login') doLogin();
  if (active.id === 'pg-admin-login') doAdminLogin();
});

// Expose functions globally for HTML inline handlers & backward compatibility
Object.assign(window, {
  nav,
  toast,
  addToCart,
  removeFromCart,
  openCart,
  closeCart,
  goToPayment,
  showPS,
  confirmUPI,
  placeCOD,
  addMore,
  copyUPI,
  doLogin,
  customerOut,
  doAdminLogin,
  adminOut,
  renderOrder,
  renderAdmin,
  filterAdminOrders,
  setStatus,
  clearAll,
  forceRefresh,
  mmFilter,
  openAddItemModal,
  openEditItemModal,
  closeItemModal,
  saveItem,
  openDelModal,
  closeDelModal,
  confirmDelete,
  toggleMobileNav,
  closeMobileNav,
  toggleAdminSidebar,
  goMenuOrHome,
  scrollToSection,
  handleMenuSearch,
  resetMenuFilters,
  simulateLunchBurst,
  toggleChaosControlPopup,
  triggerChaosControl,
});

// Boot initial state
syncGlobalMenu(getMenuItems());
initDemoButtons();
renderHomeMenu('All');
updateTopbar('home');
rehearsalBridge = startRehearsalBridge({
  getActiveOrdersCount,
  onStateChange: renderRehearsalStatusUI,
});
renderRehearsalStatusUI(rehearsalBridge.getState(), { recoveryActive: false });
window.addEventListener('resize', syncTopStripOffset);
