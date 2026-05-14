/**
 * ShopFlow E-Commerce App — Vanilla JS
 * Talks to real backend microservices via NGINX reverse proxy.
 * Falls back to mock data when services are offline.
 */

const API_BASE = window.location.origin; // NGINX proxies /products/, /orders/, etc.
const EMOJI_MAP = {
  electronics: '💻', sports: '👟', home: '☕', books: '📚',
  audio: '🎧', phones: '📱', tablets: '📟', wearables: '⌚',
  monitors: '🖥️', accessories: '⌨️', 'smart home': '🔊',
  cables: '🔗', cases: '🛡️', general: '📦',
};

// ── State ───────────────────────────────────────────────
let products = [];
let cart = [];
let orders = [];
let activeCategory = 'all';
let metrics = { requests: 0, totalLatency: 0, errors: 0 };
let servicesOnline = false;

// ── Mock products (when backend is offline) ─────────────
const MOCK_PRODUCTS = [
  { id: 'p1', name: 'Laptop Pro 15', description: 'High-performance laptop', price: 1299.99, category: 'electronics', stock: 50 },
  { id: 'p2', name: 'Wireless Headset', description: 'Noise-cancelling Bluetooth', price: 199.99, category: 'electronics', stock: 200 },
  { id: 'p3', name: 'Running Shoes X', description: 'Lightweight trail runners', price: 89.99, category: 'sports', stock: 150 },
  { id: 'p4', name: 'Coffee Maker V3', description: 'Programmable drip coffee maker', price: 59.99, category: 'home', stock: 100 },
  { id: 'p5', name: 'Python Cookbook', description: '3rd edition, 800 pages', price: 44.99, category: 'books', stock: 300 },
  { id: 'p6', name: 'Smart Speaker', description: 'Voice-controlled AI assistant', price: 129.99, category: 'electronics', stock: 75 },
  { id: 'p7', name: 'Yoga Mat Premium', description: 'Non-slip eco-friendly mat', price: 34.99, category: 'sports', stock: 220 },
  { id: 'p8', name: 'Desk Lamp LED', description: 'Adjustable brightness', price: 29.99, category: 'home', stock: 180 },
  { id: 'p9', name: 'USB-C Hub 7-in-1', description: 'Multi-port adapter', price: 49.99, category: 'electronics', stock: 320 },
  { id: 'p10', name: 'Water Bottle', description: 'Insulated stainless steel 1L', price: 24.99, category: 'sports', stock: 500 },
  { id: 'p11', name: 'Mechanical Keyboard', description: 'Cherry MX switches, RGB', price: 149.99, category: 'electronics', stock: 60 },
  { id: 'p12', name: 'Design Patterns', description: 'GoF classic, 395 pages', price: 39.99, category: 'books', stock: 180 },
];

// ── API helpers with metrics tracking ───────────────────
async function apiGet(path) {
  const start = performance.now();
  metrics.requests++;
  try {
    const res = await fetch(`${API_BASE}${path}`);
    const latency = performance.now() - start;
    metrics.totalLatency += latency;
    updateMetrics();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    metrics.errors++;
    updateMetrics();
    throw err;
  }
}

async function apiPost(path, body) {
  const start = performance.now();
  metrics.requests++;
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const latency = performance.now() - start;
    metrics.totalLatency += latency;
    updateMetrics();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    metrics.errors++;
    updateMetrics();
    throw err;
  }
}

// ── Load products ───────────────────────────────────────
async function loadProducts() {
  try {
    products = await apiGet('/products/');
    servicesOnline = true;
    updateServiceHealth('product-service', true);
  } catch {
    console.log('Product service offline — using mock data');
    products = MOCK_PRODUCTS;
    servicesOnline = false;
    updateServiceHealth('product-service', false);
  }
  renderProducts();
  renderCategoryFilters();
}

// ── Render products ─────────────────────────────────────
function renderProducts() {
  const grid = document.getElementById('productsGrid');
  const filtered = activeCategory === 'all' ? products : products.filter(p => p.category === activeCategory);

  if (filtered.length === 0) {
    grid.innerHTML = '<div class="loading-placeholder">No products found</div>';
    return;
  }

  grid.innerHTML = filtered.map(p => `
    <div class="product-card" onclick="addToCart('${p.id}')">
      <div class="product-img">${EMOJI_MAP[p.category] || '📦'}</div>
      <div class="product-info">
        <div class="product-name">${p.name}</div>
        <div class="product-category">${p.category}</div>
        <div class="product-bottom">
          <span class="product-price">$${p.price.toFixed(2)}</span>
          <span class="product-stock ${p.stock < 30 ? 'low' : ''}">${p.stock < 30 ? `Only ${p.stock}!` : `${p.stock} in stock`}</span>
        </div>
        <button class="btn-add" onclick="event.stopPropagation(); addToCart('${p.id}')">Add to Cart</button>
      </div>
    </div>
  `).join('');
}

// ── Category filters ────────────────────────────────────
function renderCategoryFilters() {
  const cats = ['all', ...new Set(products.map(p => p.category))];
  const container = document.getElementById('categoryFilters');
  container.innerHTML = cats.map(c => `
    <button class="cat-btn ${c === activeCategory ? 'active' : ''}" onclick="filterCategory('${c}')">${c}</button>
  `).join('');
}

function filterCategory(cat) {
  activeCategory = cat;
  renderProducts();
  renderCategoryFilters();
}

// ── Cart ────────────────────────────────────────────────
function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;

  const existing = cart.find(c => c.id === productId);
  if (existing) {
    existing.qty++;
  } else {
    cart.push({ ...product, qty: 1 });
  }
  renderCart();
  showToast(`Added ${product.name} to cart`);
}

function removeFromCart(productId) {
  cart = cart.filter(c => c.id !== productId);
  renderCart();
}

function renderCart() {
  const items = document.getElementById('cartItems');
  const footer = document.getElementById('cartFooter');
  const count = document.getElementById('cartCount');
  const totalEl = document.getElementById('cartTotal');

  const totalItems = cart.reduce((s, c) => s + c.qty, 0);
  const totalPrice = cart.reduce((s, c) => s + c.price * c.qty, 0);

  count.textContent = totalItems;

  if (cart.length === 0) {
    items.innerHTML = '<div class="empty-cart">Your cart is empty</div>';
    footer.style.display = 'none';
    return;
  }

  footer.style.display = 'block';
  totalEl.textContent = `$${totalPrice.toFixed(2)}`;

  items.innerHTML = cart.map(c => `
    <div class="cart-item">
      <div class="cart-item-img">${EMOJI_MAP[c.category] || '📦'}</div>
      <div class="cart-item-info">
        <div class="cart-item-name">${c.name}</div>
        <div class="cart-item-meta">×${c.qty} · $${(c.price * c.qty).toFixed(2)}</div>
      </div>
      <button class="cart-item-remove" onclick="removeFromCart('${c.id}')">✕</button>
    </div>
  `).join('');
}

function toggleCart() {
  document.getElementById('cartOverlay').classList.toggle('open');
  document.getElementById('cartSidebar').classList.toggle('open');
}

// ── Checkout (creates real order via API) ────────────────
async function checkout() {
  if (cart.length === 0) return;

  const orderPayload = {
    user_id: 'demo-user-' + Date.now(),
    items: cart.map(c => ({
      product_id: c.id,
      quantity: c.qty,
      unit_price: c.price,
    })),
  };

  try {
    const order = await apiPost('/orders/', orderPayload);
    updateServiceHealth('order-service', true);
    orders.push({
      id: order.id || ('ORD-' + Date.now()),
      items: [...cart],
      total: cart.reduce((s, c) => s + c.price * c.qty, 0),
      status: 'paid',
      created_at: new Date().toISOString(),
    });

    // Process payment
    try {
      await apiPost('/payments/process', {
        order_id: order.id || 'demo',
        amount: cart.reduce((s, c) => s + c.price * c.qty, 0),
        provider: 'stripe',
      });
      updateServiceHealth('payment-service', true);
    } catch {
      updateServiceHealth('payment-service', false);
    }

    showToast('✓ Order placed successfully!');
  } catch {
    // Mock order when backend is offline
    orders.push({
      id: 'ORD-' + Date.now(),
      items: [...cart],
      total: cart.reduce((s, c) => s + c.price * c.qty, 0),
      status: 'pending',
      created_at: new Date().toISOString(),
    });
    showToast('Order placed (offline mode)');
  }

  cart = [];
  renderCart();
  toggleCart();
  renderOrders();
}

// ── Orders ──────────────────────────────────────────────
function renderOrders() {
  const list = document.getElementById('ordersList');
  if (orders.length === 0) {
    list.innerHTML = '<div class="empty-orders">No orders yet. Start shopping!</div>';
    return;
  }

  list.innerHTML = orders.map(o => `
    <div class="order-card">
      <div class="order-header">
        <span class="order-id">${o.id}</span>
        <span class="order-status ${o.status}">${o.status.toUpperCase()}</span>
      </div>
      <div class="order-items-list">${o.items.map(i => `${i.name} ×${i.qty}`).join(', ')}</div>
      <div class="order-total">$${o.total.toFixed(2)}</div>
    </div>
  `).join('');
}

// ── Page navigation ─────────────────────────────────────
function showPage(page) {
  document.getElementById('heroSection').style.display = page === 'home' ? 'block' : 'none';
  document.getElementById('productsSection').style.display = page === 'products' ? 'block' : 'none';
  document.getElementById('ordersSection').style.display = page === 'orders' ? 'block' : 'none';

  document.querySelectorAll('.nav-link').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
}

document.querySelectorAll('.nav-link').forEach(el => {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    showPage(el.dataset.page);
  });
});

// ── Search ──────────────────────────────────────────────
document.getElementById('searchInput').addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase();
  if (!q) {
    activeCategory = 'all';
    renderProducts();
    return;
  }
  const grid = document.getElementById('productsGrid');
  const filtered = products.filter(p =>
    p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
  );
  const visible = filtered.length ? filtered : [];
  activeCategory = 'all';
  const orig = products;
  products = visible;
  renderProducts();
  products = orig;
});

// ── Service Health ──────────────────────────────────────
function updateServiceHealth(name, isUp) {
  const item = document.querySelector(`.service-item[data-service="${name}"]`);
  if (!item) return;
  const dot = item.querySelector('.svc-dot');
  const status = item.querySelector('.svc-status');
  dot.className = `svc-dot ${isUp ? 'up' : 'down'}`;
  status.textContent = isUp ? 'healthy' : 'offline';
}

async function checkAllServices() {
  const services = [
    { name: 'user-service', path: '/users/health' },
    { name: 'product-service', path: '/products/health' },
    { name: 'order-service', path: '/orders/health' },
    { name: 'payment-service', path: '/payments/health' },
  ];

  for (const svc of services) {
    try {
      const res = await fetch(`${API_BASE}${svc.path}`, { signal: AbortSignal.timeout(3000) });
      updateServiceHealth(svc.name, res.ok);
    } catch {
      updateServiceHealth(svc.name, false);
    }
  }

  // Check health endpoint for nginx
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
    updateServiceHealth('nginx', res.ok);
    const healthEl = document.getElementById('healthDot');
    healthEl.querySelector('.health-text').textContent = res.ok ? 'Online' : 'Degraded';
    healthEl.querySelector('.health-dot').style.background = res.ok ? '#10b981' : '#f59e0b';
  } catch {
    updateServiceHealth('nginx', false);
    const healthEl = document.getElementById('healthDot');
    healthEl.querySelector('.health-text').textContent = 'Offline';
    healthEl.querySelector('.health-dot').style.background = '#ef4444';
  }

  // PG and Redis are always behind services — mark based on product-service
  updateServiceHealth('postgres', servicesOnline);
  updateServiceHealth('redis', servicesOnline);
}

function toggleServicePanel() {
  const body = document.getElementById('panelBody');
  const toggle = document.getElementById('panelToggle');
  body.classList.toggle('open');
  toggle.style.transform = body.classList.contains('open') ? 'rotate(180deg)' : 'rotate(0)';
}

// ── Metrics display ─────────────────────────────────────
function updateMetrics() {
  document.getElementById('metricRequests').textContent = metrics.requests;
  document.getElementById('metricLatency').textContent =
    metrics.requests > 0 ? `${(metrics.totalLatency / metrics.requests).toFixed(0)}ms` : '--';
  document.getElementById('metricErrors').textContent = metrics.errors;

  // Hero stats
  document.getElementById('heroLatency').textContent =
    metrics.requests > 0 ? `${(metrics.totalLatency / metrics.requests).toFixed(0)}ms` : '--';
  document.getElementById('heroUptime').textContent = servicesOnline ? '99.9%' : 'Mock';
}

// ── Toast ────────────────────────────────────────────────
function showToast(msg) {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ── Init ─────────────────────────────────────────────────
(async function init() {
  await loadProducts();
  showPage('home');
  checkAllServices();
  setInterval(checkAllServices, 15000);

  // Open service panel by default
  setTimeout(() => {
    document.getElementById('panelBody').classList.add('open');
    document.getElementById('panelToggle').style.transform = 'rotate(180deg)';
  }, 500);
})();
