'use strict';

const $ = id => document.getElementById(id);
const esc = s => DFUtil.escapeHtml ? DFUtil.escapeHtml(s) : String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const price = v => DFUtil.formatPrice(v);

const state = {
    products: [], categories: [], settings: {},
    page: 1, perPage: 12, totalPages: 1,
    search: '', category: 'all',
    pickupPoints: [], promo: null,
    selectedPickup: null, selectedCartIds: [],
    reviewRating: 5
};

function toast(text, type = '') {
    const box = $('toastBox');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

function hideCookieBanner() { if (window.cookieBannerEl) window.cookieBannerEl.style.display = 'none'; }
function showCookieBanner() {
    if (window.cookieBannerEl && Store.getSession() && !Store.getCookieOk()) window.cookieBannerEl.style.display = 'flex';
}

function updateBadges() {
    const cart = Store.getCart();
    const cartCount = $('cartCount');
    if (cartCount) cartCount.textContent = cart.reduce((s, i) => s + i.quantity, 0);
}

function updateAuthButton() {
    const btn = $('authBtn'), el = $('authBtnText');
    if (!btn || !el) return;
    if (Auth.isLoggedIn()) {
        const u = Auth.current();
        btn.classList.add('auth-icon-btn');
        if (u.role === 'admin') { el.innerHTML = '<img class="icon-img" src="images/icon.admin.png" alt="Админка">'; btn.title = 'Админка'; }
        else { el.innerHTML = '<img class="icon-img" src="images/icon.png" alt="Профиль">'; btn.title = 'Личный кабинет'; }
    } else {
        btn.classList.remove('auth-icon-btn');
        el.textContent = 'Войти'; btn.title = 'Войти';
    }
}

function toggleCart(open) {
    $('cartPanel').classList.toggle('open', open);
    $('cartOverlay').classList.toggle('active', open);
    if (open) renderCart();
}

async function loadCatalog() {
    try {
        const [prodRes, catRes] = await Promise.all([
            fetch('/api/products').then(r => r.json()),
            fetch('/api/categories').then(r => r.json())
        ]);
        state.products = Array.isArray(prodRes) ? prodRes.filter(p => !p.hidden) : [];
        state.categories = Array.isArray(catRes) ? catRes : [];
        renderCategoryFilter();
        renderProducts();
    } catch (e) { console.error(e); toast('Не удалось загрузить каталог', 'error'); }
}

function renderCategoryFilter() {
    const sel = $('categoryFilter');
    if (!sel) return;
    sel.innerHTML = '<option value="all">Все товары</option>' + state.categories.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
}

function filteredProducts() {
    const q = state.search.trim().toLowerCase();
    return state.products.filter(p => (state.category === 'all' || p.category === state.category) && (!q || (p.name||'').toLowerCase().includes(q) || (p.description||'').toLowerCase().includes(q)));
}

function renderMediaHtml(media, p) {
    const arr = (media && media.length) ? media : [{ type: 'image', url: p.image || 'images/placeholder.png' }];
    
    // Создаем слайды
    const slides = arr.map(m => `
        <div class="media-slide">
            ${m.type === 'video'
                ? `<video src="${esc(m.url)}" muted autoplay loop playsinline class="product-img"></video>`
                : `<img class="product-img" src="${esc(m.url)}" alt="${esc(p.name)}">`}
        </div>
    `);

    // Клонируем первую и последнюю для зацикливания
    const firstClone = slides[0];
    const lastClone = slides[slides.length - 1];
    
    // Собираем ленту: [последняя, ...все..., первая]
    const allSlides = [lastClone, ...slides, firstClone].join('');

    return `
        <div class="media-container">
            <div class="media-track" style="transform: translateX(-100%);">
                ${allSlides}
            </div>
        </div>
    `;
}

function renderProducts() {
    const grid = $('productsGrid');
    if (!grid) return;
    const list = filteredProducts();
    state.totalPages = Math.max(1, Math.ceil(list.length / state.perPage));
    if (state.page > state.totalPages) state.page = 1;
    const slice = list.slice((state.page - 1) * state.perPage, state.page * state.perPage);

    grid.innerHTML = slice.map(p => {
        return `
        <article class="product-card" data-id="${p.id}" data-animated="false">
            <div class="product-media" data-media-index="0">${renderMediaHtml(p.media, p)}</div>
            <div class="product-info">
                <span class="product-category">${esc(p.category || '')}</span>
                <h3 class="product-name">${esc(p.name)}</h3>
                <div class="product-bottom">
                    <div class="product-price">
                        ${p.old_price && p.old_price > p.price 
                            ? `<span class="new-price">${price(p.price)}</span> <s class="old-price">${price(p.old_price)}</s>` 
                            : price(p.price)}
                    </div>
                    <div class="product-actions">
                        <button class="btn-accent btn-add-cart" data-action="add" title="В корзину">
                            <img src="images/cart.png" alt="В корзину">
                        </button>
                        <button class="btn-icon-square" data-action="quickview" title="Быстрый просмотр">
                            <img src="images/eye.png" alt="Просмотр">
                        </button>
                    </div>
                </div>
            </div>
        </article>`;
    }).join('');

    renderPagination();
    const noRes = $('noResults');
    if (noRes) noRes.hidden = list.length > 0;
    updateBadges();

    initCarouselAnimation();
}

function initCarouselAnimation() {
    const cards = document.querySelectorAll('.product-card[data-animated="false"]');
    
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const card = entry.target;
                const p = state.products.find(x => x.id === Number(card.dataset.id));
                const sorted = sortMedia(p?.media);
                
                               if (sorted.length > 1) {
                    const track = card.querySelector('.media-track');
                    if (track) {
                        let currentIdx = 1; // Начинаем с реальной первой
                        const total = sorted.length;
                        
                        const interval = setInterval(() => {
                            currentIdx++;
                            if (currentIdx > total) {
                                // Дошли до клона первой. Едем к нему.
                                track.style.transform = `translateX(-${currentIdx * 100}%)`;
                                // После анимации мгновенно возвращаемся на реальную первую
                                setTimeout(() => {
                                    clearInterval(interval);
                                    track.style.transition = 'none';
                                    track.style.transform = `translateX(-100%)`;
                                    setTimeout(() => track.style.transition = 'transform 0.3s ease-in-out', 50);
                                }, 300);
                            } else {
                                track.style.transform = `translateX(-${currentIdx * 100}%)`;
                            }
                        }, 500);
                    }
                }
                
                card.dataset.animated = 'true';
                observer.unobserve(card);
            }
        });
    }, { threshold: 0.5 });

    cards.forEach(card => observer.observe(card));
}

function renderPagination() {
    const box = $('pagination');
    if (!box) return;
    if (state.totalPages <= 1) { box.innerHTML = ''; return; }
    let html = '';
    for (let i = 1; i <= state.totalPages; i++) html += `<button class="page-btn ${i === state.page ? 'active' : ''}" data-page-num="${i}">${i}</button>`;
    box.innerHTML = html;
}

function resetFilters() {
    state.search = ''; state.category = 'all'; state.page = 1;
    $('searchInput').value = ''; $('categoryFilter').value = 'all';
    renderProducts();
}

function renderBanner() {
    const box = $('catalogBanner');
    if (!box) return;
    const img = state.settings.bannerImage;
    box.innerHTML = img ? `<div class="catalog-banner"><img src="${esc(img)}" alt="Акция"></div>` : '';
}

function cartTotals() {
    const cart = Store.getCart();
    const selectedItems = cart.filter(i => state.selectedCartIds.includes(i.id));
    const items = selectedItems.reduce((s, i) => s + i.quantity, 0);
    const total = selectedItems.reduce((s, i) => s + i.quantity * i.price, 0);
    const discount = state.promo ? Math.round(total * state.promo.value / 100) : 0;
    return { items, total, discount, payable: Math.max(0, total - discount) };
}

function renderCart() {
    const box = $('cartItems');
    if (!box) return;
    const cart = Store.getCart();
    if (!cart.length) box.innerHTML = '<div class="cart-empty">Корзина пуста</div>';
    else {
        box.innerHTML = cart.map(i => {
            const isChecked = state.selectedCartIds.includes(i.id);
            return `
            <div class="cart-item" style="display:flex; gap:8px; align-items:center;">
                <label style="display:flex; align-items:center; cursor:pointer;">
                    <input type="checkbox" class="cart-item-check" data-id="${i.id}" ${isChecked ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--accent);">
                </label>
                <img src="${esc(i.image || 'images/placeholder.png')}" alt="" style="width:44px; height:44px; border-radius:6px; object-fit:cover;">
                <div class="cart-item-info" style="flex:1;">
                    <span class="cart-item-name" style="font-size:12px;">${esc(i.name)}</span>
                    <span class="cart-item-price" style="color:var(--accent);">${price(i.price)}</span>
                    <div class="qty-control" style="margin-top:2px;">
                        <button data-cart="dec" data-id="${i.id}" style="width:22px; height:22px;">−</button>
                        <span style="min-width:18px; text-align:center;">${i.quantity}</span>
                        <button data-cart="inc" data-id="${i.id}" style="width:22px; height:22px;">+</button>
                    </div>
                </div>
                <button class="cart-item-remove" data-cart="remove" data-id="${i.id}" title="Убрать" style="font-size:18px;">×</button>
            </div>`;
        }).join('');
    }
    const t = cartTotals();
    $('totalItems').textContent = t.items;
    $('totalDiscount').textContent = '−' + price(t.discount);
    $('totalPrice').textContent = price(t.payable);
    $('checkoutBtn').disabled = t.items === 0;
}

function changeQty(id, delta) {
    const cart = Store.getCart();
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
        const idx = cart.indexOf(item); cart.splice(idx, 1);
        state.selectedCartIds = state.selectedCartIds.filter(cid => cid !== id);
    }
    Store.setCart(cart); renderCart(); updateBadges();
}

async function applyPromo() {
    const code = $('promoInput').value.trim();
    const msg = $('promoMessage');
    if (!code) { msg.textContent = 'Введите промокод'; msg.className = 'promo-message error'; return; }
    try {
        const res = await fetch('/api/promo/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, subtotal: cartTotals().total }) });
        const data = await res.json();
        if (data.success) { state.promo = data.promo; msg.textContent = `Промокод применён: −${price(data.discount)}`; msg.className = 'promo-message ok'; }
        else { state.promo = null; msg.textContent = data.error || 'Промокод не найден'; msg.className = 'promo-message error'; }
    } catch (e) { msg.textContent = 'Ошибка проверки'; msg.className = 'promo-message error'; }
    renderCart();
}

function openQuickView(id) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    hideCookieBanner();
    const variants = (p.variants && p.variants.length) ? p.variants : [p];
    const current = variants[0];
    $('quickViewBody').innerHTML = `
        <div class="quick-view-body">
            <div class="qv-media">${renderMediaHtml(current.media || p.media, p)}</div>
            <div class="quick-view-info">
                <span class="product-category">${esc(current.category || p.category || '')}</span>
                <h2 style="color:#fff;">${esc(current.name || p.name)}</h2>
                <div class="product-price" style="font-size:24px;">${price(current.price || p.price)}</div>
                <div class="qv-thumbs" style="display:flex; gap:4px; margin:8px 0; flex-wrap:wrap;">
                    ${variants.map((v, i) => `
                        <button class="qv-thumb" data-var-index="${i}" style="width:48px;height:48px;border-radius:6px;overflow:hidden;border:1px solid var(--border);padding:0;background:none;cursor:pointer;">
                            ${(v.media && v.media[0])
                                ? (v.media[0].type === 'video'
                                    ? `<video src="${esc(v.media[0].url)}" muted style="width:100%;height:100%;object-fit:cover;"></video>`
                                    : `<img src="${esc(v.media[0].url)}" style="width:100%;height:100%;object-fit:cover;">`)
                                : `<img src="${esc(v.image || p.image)}" style="width:100%;height:100%;object-fit:cover;">`}
                        </button>
                    `).join('')}
                </div>
                <div class="qv-sizes" style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:8px;">
                    ${(current.sizes || []).map(s => `<button class="btn-ghost qv-size" data-size="${esc(s)}" style="padding:4px 8px; font-size:12px;">${esc(s)}</button>`).join('')}
                </div>
                <p style="color:var(--text-2); font-size:14px;">${esc(current.description || p.description || '')}</p>
                <div style="display:flex; gap:6px; margin-top:8px;">
                    <button class="btn-accent btn-add-cart" data-qv-add="${p.id}" title="В корзину">
                        <img src="images/cart.png" alt="В корзину">
                    </button>
                </div>
            </div>
        </div>`;
    $('quickViewModal').classList.add('open');
}

function renderPage(key) {
    hideCookieBanner();
    const pages = Store.getPages();
    let page = pages[key] || '';
    if (key === 'contacts') {
        const s = state.settings;
        page = `<p><b>Компания:</b> ${esc(s.legalName || '')}</p><p><b>ИНН:</b> ${esc(s.inn || '')}</p><p><b>Email:</b> ${esc(s.email || '')}</p><p><b>Телефон:</b> ${esc(s.phone || '')}</p><p><b>Адрес:</b> ${esc(s.address || '')}</p>`;
    }
    const titles = { about: 'О нас', delivery: 'Доставка и оплата', faq: 'Часто спрашивают', offer: 'Публичная оферта', privacy: 'Политика конфиденциальности', 'personal-data': 'Обработка персональных данных', contacts: 'Контакты' };
    $('pageBody').innerHTML = `<h2 class="modal-title" style="margin-bottom:12px;">${titles[key] || key}</h2><div style="color:var(--text-2); font-size:14px; line-height:1.7;">${page}</div>`;
    $('pageModal').classList.add('open');
}

function openCheckout() {
    if (!Auth.isLoggedIn()) { toast('Войдите в аккаунт', 'error'); toggleCart(false); window.location.href = 'login.html'; return; }
    hideCookieBanner();
    state.selectedPickup = null;
    $('checkoutPickupId').value = '';
    $('checkoutPickupTitle').textContent = 'Пункт выдачи не выбран';
    $('checkoutPickupAddress').textContent = 'Нажмите на карту';
    $('checkoutTotal').textContent = price(cartTotals().payable);
    $('checkoutModal').classList.add('open');
    toggleCart(false);
}

async function loadPickupPointsForMap() {
    if (state.pickupPoints.length) {
        initPickupMap();
        return;
    }
    try {
        const res = await fetch('/api/pickup');
        const data = await res.json();
        state.pickupPoints = Array.isArray(data) ? data : (data.points || []);
        initPickupMap();
    } catch (e) { toast('Не удалось загрузить ПВЗ', 'error'); }
}

function initPickupMap() {
    if (typeof ymaps === 'undefined') {
        console.error('Яндекс Карты API не загружен.');
        return;
    }

    const loader = $('mapLoader');
    if (loader) loader.style.display = 'flex';

    const createMap = () => {
        if (typeof ymaps.Clusterer === 'undefined') {
            setTimeout(createMap, 100);
            return;
        }

        ymaps.ready(() => {
            const map = new ymaps.Map('pickupMap', {
                center: [55.75, 37.61],
                zoom: 5,
                controls: ['zoomControl', 'fullscreenControl']
            });

            // Настройка кластера (кружки с цифрами)
            const clusterer = new ymaps.Clusterer({
                clusterIcons: [{
                    href: 'images/cluster.png',
                    size: [40, 40],
                    offset: [-20, -20]
                }],
                clusterIconContentLayout: ymaps.templateLayoutFactory.createClass(
                    '<div style="' +
                        'color: #000; font-weight: bold; font-size: 13px;' +
                        'display: flex; align-items: center; justify-content: center;' +
                        'width: 40px; height: 40px;' +
                    '">$[properties.geoObjects.length]</div>'
                ),
                groupByCoordinates: false,
                clusterDisableClickZoom: true,
                clusterHideIconOnBalloonOpen: false,
                geoObjectHideIconOnBalloonOpen: false
            });

            let hasPoints = false;
            const geoObjects = [];

            state.pickupPoints.forEach(point => {
                if (!point.lat || !point.lng) return;
// Оставляем только Россию (включая Калининград)
const isRussia = (
    (point.lat >= 41 && point.lat <= 82 && point.lng >= 19 && point.lng <= 180) || // Материковая часть
    (point.lat >= 54 && point.lat <= 56 && point.lng >= 19 && point.lng <= 23)    // Калининград
);
if (!isRussia) return;
                hasPoints = true;

                // Настройка одиночной метки
                const placemark = new ymaps.Placemark([point.lat, point.lng], {
                    balloonContent: `<b>${esc(point.city)}</b><br>${esc(point.address)}<br><span style="color:gray">${esc(point.name || 'ПВЗ')}</span>`,
                    hintContent: `${esc(point.city)}, ${esc(point.address)}`
                }, {
                    iconLayout: 'default#image',
                    iconImageHref: 'images/marker.png',
                    iconImageSize: [32, 32],
                    iconImageOffset: [-16, -32]
                });

                placemark.events.add('click', () => { selectPickup(point.id); });
                geoObjects.push(placemark);
            });

            if (geoObjects.length > 0) {
                clusterer.add(geoObjects);
                map.geoObjects.add(clusterer);
            }

            if (hasPoints && state.pickupPoints[0].lat) {
                map.setCenter([state.pickupPoints[0].lat, state.pickupPoints[0].lng], 10);
            }

            setTimeout(() => {
                if (loader) loader.style.display = 'none';
            }, 500);
        });
    };

    createMap();
}

function renderPickupListForMap(filterText = '') {
    const box = $('pickupPointsList');
    if (!box) return;
    
    const query = filterText.toLowerCase().trim();
    const filtered = state.pickupPoints.filter(p => {
        if (!query) return true;
        return (p.city || '').toLowerCase().includes(query) || 
               (p.address || '').toLowerCase().includes(query);
    });

    if (!filtered.length) { 
        box.innerHTML = '<div class="cart-empty">Ничего не найдено</div>'; 
        return; 
    }
    
    box.innerHTML = filtered.slice(0, 100).map(p => `
        <div class="order-card" style="display:flex; justify-content:space-between; align-items:center; gap:8px; cursor:pointer; margin-bottom:4px;" data-pickup-id="${p.id}">
            <div><b style="color:#fff; font-size:13px;">${esc(p.city)}, ${esc(p.address)}</b><div style="font-size:11px; color:var(--text-3);">${esc(p.name || 'ПВЗ')}</div></div>
            <span style="color:var(--accent); font-size:12px;">Выбрать</span>
        </div>`).join('');
}

function selectPickup(id) {
    const p = state.pickupPoints.find(x => String(x.id) === String(id));
    if (!p) return;
    state.selectedPickup = p;
    $('checkoutPickupId').value = p.id;
    $('checkoutPickupTitle').textContent = `${p.city}, ${p.name || 'ПВЗ'}`;
    $('checkoutPickupAddress').textContent = p.address;
    $('mapModal').classList.remove('open');
    toast('Пункт выдачи выбран', 'success');
}

async function submitOrder() {
    const cart = Store.getCart();
    const selectedItems = cart.filter(i => state.selectedCartIds.includes(i.id));
    if (!selectedItems.length) { toast('Выберите товары', 'error'); return; }
    if (!state.selectedPickup) { toast('Выберите ПВЗ', 'error'); return; }
    const btn = $('payBtn'); btn.disabled = true; btn.textContent = 'Создаём заказ...';
    try {
        const user = Auth.current();
        const orderRes = await fetch('/api/order', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, Store.authHeaders()),
            body: JSON.stringify({
                name: user.name, phone: user.phone, email: user.email,
                address: `ПВЗ СДЭК: ${state.selectedPickup.city}, ${state.selectedPickup.address} (ID ${state.selectedPickup.id})`,
                comment: '', items: selectedItems,
                promoCode: state.promo ? state.promo.code : null
            })
        });
        const orderData = await orderRes.json();
        if (!orderData.success) { toast(orderData.error || 'Ошибка', 'error'); btn.disabled = false; btn.innerHTML = 'Оплатить <img src="images/pay.png" style="width:16px;margin-left:4px;">'; return; }
        const orderId = orderData.orderId;
        btn.textContent = 'Открываем оплату...';
        const payRes = await fetch('/api/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) });
        const payData = await payRes.json();
        if (payData.success && payData.confirmation_url) window.location.href = payData.confirmation_url;
        else {
            Store.setCart([]); state.selectedCartIds = []; state.promo = null;
            updateBadges(); $('checkoutModal').classList.remove('open');
            window.location.href = 'payment.html?orderId=' + orderId;
        }
    } catch (e) { toast('Ошибка сети', 'error'); btn.disabled = false; btn.innerHTML = 'Оплатить <img src="images/pay.png" style="width:16px;margin-left:4px;">'; }
}

function switchProfileTab(tab) {
    document.querySelectorAll('#profileModal .tab').forEach(b => b.classList.toggle('active', b.dataset.profileTab === tab));
    $('profileOrders').style.display = tab === 'orders' ? 'block' : 'none';
    $('profileReview').style.display = tab === 'review' ? 'block' : 'none';
    if (tab === 'orders') loadMyOrders();
    if (tab === 'review') loadBoughtProductsForReview();
}

async function loadMyOrders() {
    const box = $('myOrdersList'); box.innerHTML = '<p>Загрузка...</p>';
    try {
        const res = await fetch('/api/orders/my', { headers: Store.authHeaders() });
        if (res.status === 401) { box.innerHTML = '<p>Войдите заново</p>'; return; }
        const orders = await res.json();
        if (!orders.length) { box.innerHTML = '<p style="color:var(--text-2);">Заказов нет.</p>'; return; }
        const labels = { paid: 'Оплачен', pending: 'Ожидает', canceled: 'Отменён' };
        const statusLabels = { active: 'Оформлен', shipped: 'В доставке', delivering: 'Доставляется', arrived: 'Приехал', done: 'Завершён', canceled: 'Отменён' };
        box.innerHTML = orders.map(o => `
            <div class="order-card">
                <h4>Заказ №${o.id} · ${price(o.total)}</h4>
                <div style="color:var(--text-3); font-size:12px;">${new Date(o.createdAt || o.created_at).toLocaleDateString('ru-RU')}</div>
                <div class="order-status ${o.payment_status}">${labels[o.payment_status] || o.payment_status} · ${statusLabels[o.status] || o.status}</div>
                <a href="payment.html?orderId=${o.id}" style="color:var(--accent); font-size:12px;">Страница оплаты →</a>
            </div>`).join('');
    } catch (e) { box.innerHTML = '<p style="color:var(--danger);">Ошибка загрузки</p>'; }
}

async function loadBoughtProductsForReview() {
    const box = $('reviewProductsList');
    if (!box) return;
    box.innerHTML = 'Загрузка...';
    try {
        const res = await fetch('/api/orders/my', { headers: Store.authHeaders() });
        const orders = await res.json();
        const boughtIds = new Set();
        orders.forEach(o => (o.items || []).forEach(i => boughtIds.add(i.id)));
        
        const boughtProducts = state.products.filter(p => boughtIds.has(p.id));
        
        if (!boughtProducts.length) {
            box.innerHTML = '<p style="color:var(--text-2); font-size:12px;">Вы еще ничего не купили.</p>';
            return;
        }

        box.innerHTML = boughtProducts.map(p => `
            <div class="product-card" style="display:flex; gap:8px; align-items:center; padding:6px; border:1px solid var(--border); border-radius:8px;">
                <img src="${esc(p.image || 'images/placeholder.png')}" style="width:50px; height:50px; object-fit:cover; border-radius:6px;">
                <div style="flex:1;">
                    <div style="font-size:12px; color:#fff; font-weight:600;">${esc(p.name)}</div>
                    <div style="font-size:11px; color:var(--accent);">${price(p.price)}</div>
                </div>
                <input type="radio" name="reviewProductId" value="${p.id}" style="accent-color:var(--accent); width:18px; height:18px; cursor:pointer;">
            </div>
        `).join('');
    } catch (e) { box.innerHTML = 'Ошибка'; }
}

function initReviewStars() {
    const starBox = $('reviewStars');
    if (!starBox) return;
    starBox.querySelectorAll('[data-star]').forEach(star => {
        star.addEventListener('click', (e) => {
            state.reviewRating = Number(e.target.dataset.star);
            updateStarsUI();
        });
    });
    function updateStarsUI() {
        starBox.querySelectorAll('[data-star]').forEach(s => {
            s.style.color = Number(s.dataset.star) <= state.reviewRating ? 'var(--accent)' : 'var(--text-3)';
        });
    }
    updateStarsUI();
}

async function submitReview() {
    const text = $('reviewText').value.trim();
    const selectedRadio = document.querySelector('input[name="reviewProductId"]:checked');
    if (!selectedRadio) { toast('Выберите товар', 'error'); return; }
    if (text.length < 3) { toast('Слишком коротко', 'error'); return; }
    
    const res = await fetch('/api/comments', { 
        method: 'POST', 
        headers: Object.assign({ 'Content-Type': 'application/json' }, Store.authHeaders()), 
        body: JSON.stringify({ 
            productId: selectedRadio.value, 
            text: text,
            rating: state.reviewRating
        }) 
    });
    const data = await res.json();
    if (data.success) { toast('Спасибо! Отзыв на проверке', 'success'); $('reviewText').value = ''; }
    else toast(data.error || 'Ошибка', 'error');
}

async function loadSettings() {
    try {
        const res = await fetch('/api/settings').then(r => r.json());
        state.settings = res || {};
        renderBanner();
    } catch (e) {}
}

function initToTop() {
    const btn = $('toTop');
    if (!btn) return;
    window.addEventListener('scroll', () => btn.classList.toggle('visible', window.scrollY > 400));
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
}

function bindEvents() {
    $('cartBtn')?.addEventListener('click', () => toggleCart(true));
    $('closeCartBtn')?.addEventListener('click', () => toggleCart(false));
    $('cartOverlay')?.addEventListener('click', () => toggleCart(false));

    const menuBtn = $('menuToggleBtn'), menuPopup = $('siteMenuPopup');
    if (menuBtn && menuPopup) {
        menuBtn.addEventListener('click', (e) => { e.stopPropagation(); menuPopup.classList.toggle('open'); });
        document.addEventListener('click', (e) => { if (!menuPopup.contains(e.target) && !menuBtn.contains(e.target)) menuPopup.classList.remove('open'); });
    }

    $('authBtn')?.addEventListener('click', () => {
        if (Auth.isLoggedIn()) {
            if (Auth.isAdmin()) window.location.href = 'admin.html';
            else { hideCookieBanner(); $('profileModal').classList.add('open'); switchProfileTab('orders'); }
        } else window.location.href = 'login.html';
    });

    document.addEventListener('click', e => {
        const link = e.target.closest('[data-page]');
        if (link) { e.preventDefault(); renderPage(link.dataset.page); menuPopup?.classList.remove('open'); }
    });

    $('searchInput')?.addEventListener('input', e => { state.search = e.target.value; state.page = 1; renderProducts(); });
    $('categoryFilter')?.addEventListener('change', e => { state.category = e.target.value; state.page = 1; renderProducts(); });
    $('resetFilters')?.addEventListener('click', resetFilters);
    $('noResultsReset')?.addEventListener('click', resetFilters);

    $('pagination')?.addEventListener('click', e => {
        const btn = e.target.closest('[data-page-num]');
        if (btn) { state.page = Number(btn.dataset.pageNum); renderProducts(); document.getElementById('catalog').scrollIntoView({ behavior: 'smooth' }); }
    });

    $('productsGrid')?.addEventListener('click', e => {
        const card = e.target.closest('.product-card');
        if (!card) return;
        const id = Number(card.dataset.id);
        if (e.target.closest('[data-action="add"]')) {
            const p = state.products.find(x => x.id === id);
            if (p) {
                const cart = Store.getCart();
                const existing = cart.find(i => i.id === p.id);
                if (existing) existing.quantity += 1;
                else { cart.push({ id: p.id, name: p.name, price: p.price, image: p.image, quantity: 1 }); state.selectedCartIds.push(p.id); }
                Store.setCart(cart); updateBadges(); toast('Добавлено в корзину', 'success');
            }
        }
        if (e.target.closest('[data-action="quickview"]')) openQuickView(id);
    });

    // Свайп и перетаскивание картинок (работает на ПК и мобилках)
    let startX = 0;
    let currentCard = null;
    let isDragging = false;

    const onStart = (e) => {
        const mediaBox = e.target.closest('.product-media');
        if (!mediaBox) return;
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        startX = clientX;
        currentCard = mediaBox.closest('.product-card');
        mediaBox.dataset.userInteracting = 'true';
        isDragging = true;
        
        const track = mediaBox.querySelector('.media-track');
        if (track) track.style.transition = 'none';
    };

        const onEnd = (e) => {
        if (!isDragging || !currentCard) return;
        isDragging = false;
        const mediaBox = currentCard.querySelector('.product-media');
        const clientX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
        const diff = startX - clientX;

        const track = mediaBox.querySelector('.media-track');
        if (track) track.style.transition = 'transform 0.3s ease-in-out';

        if (Math.abs(diff) > 50) {
            const p = state.products.find(x => x.id === Number(currentCard.dataset.id));
            const sorted = sortMedia(p?.media);
            if (sorted.length < 2) return;

            // Текущий виртуальный индекс (с учетом клонов, реальная первая картинка = индекс 1)
            let idx = Number(mediaBox.dataset.mediaIndex || 1); 
            
            if (diff > 0) {
                // Свайп влево (следующая)
                idx++;
                if (idx > sorted.length) {
                    // Дошли до клона первой. Едем к нему.
                    track.style.transform = `translateX(-${idx * 100}%)`;
                    // После анимации мгновенно возвращаемся на реальную первую
                    setTimeout(() => {
                        track.style.transition = 'none';
                        track.style.transform = `translateX(-100%)`;
                        mediaBox.dataset.mediaIndex = 1;
                        setTimeout(() => track.style.transition = 'transform 0.3s ease-in-out', 50);
                    }, 300);
                    return;
                }
            } else {
                // Свайп вправо (предыдущая)
                idx--;
                if (idx < 0) {
                    // Дошли до клона последней. Едем к нему.
                    track.style.transform = `translateX(-${idx * 100}%)`;
                    // После анимации мгновенно возвращаемся на реальную последнюю
                    setTimeout(() => {
                        track.style.transition = 'none';
                        track.style.transform = `translateX(-${sorted.length * 100}%)`;
                        mediaBox.dataset.mediaIndex = sorted.length;
                        setTimeout(() => track.style.transition = 'transform 0.3s ease-in-out', 50);
                    }, 300);
                    return;
                }
            }
            
            mediaBox.dataset.mediaIndex = idx;
            track.style.transform = `translateX(-${idx * 100}%)`;
        } else {
            // Если свайпа не было, возвращаем на место
            const idx = Number(mediaBox.dataset.mediaIndex || 1);
            if (track) track.style.transform = `translateX(-${idx * 100}%)`;
        }

        setTimeout(() => {
            if (mediaBox) mediaBox.dataset.userInteracting = 'false';
        }, 2000);

        currentCard = null;
    };

    $('productsGrid')?.addEventListener('touchstart', onStart, { passive: true });
    $('productsGrid')?.addEventListener('touchend', onEnd);
    $('productsGrid')?.addEventListener('mousedown', onStart);
    $('productsGrid')?.addEventListener('mouseup', onEnd);

    $('closeQuickView')?.addEventListener('click', () => { $('quickViewModal').classList.remove('open'); showCookieBanner(); });
    $('quickViewModal')?.addEventListener('click', e => {
        if (e.target === $('quickViewModal')) { $('quickViewModal').classList.remove('open'); showCookieBanner(); }
        const add = e.target.closest('[data-qv-add]');
        if (add) {
            const p = state.products.find(x => x.id === Number(add.dataset.qvAdd));
            if (p) {
                const cart = Store.getCart();
                const existing = cart.find(i => i.id === p.id);
                if (existing) existing.quantity += 1;
                else { cart.push({ id: p.id, name: p.name, price: p.price, image: p.image, quantity: 1 }); state.selectedCartIds.push(p.id); }
                Store.setCart(cart); updateBadges(); toast('Добавлено в корзину', 'success');
            }
        }
        const thumb = e.target.closest('.qv-thumb');
        if (thumb) {
            const p = state.products.find(x => x.id === Number($('quickViewBody').querySelector('[data-qv-add]')?.dataset.qvAdd));
            if (!p) return;
            const variants = (p.variants && p.variants.length) ? p.variants : [p];
            const idx = Number(thumb.dataset.varIndex);
            const v = variants[idx] || p;
            const newP = Object.assign({}, p, { name: v.name || p.name, price: v.price || p.price, description: v.description || p.description, media: v.media || p.media, sizes: v.sizes || [] });
            openQuickView(newP.id);
        }
    });

    $('cartItems')?.addEventListener('click', e => {
        const act = e.target.dataset.cart;
        const id = Number(e.target.dataset.id);
        if (e.target.classList.contains('cart-item-check')) {
            const isChecked = e.target.checked;
            if (isChecked) { if (!state.selectedCartIds.includes(id)) state.selectedCartIds.push(id); }
            else state.selectedCartIds = state.selectedCartIds.filter(cid => cid !== id);
            renderCart();
            return;
        }
        if (act === 'inc') changeQty(id, 1);
        if (act === 'dec') changeQty(id, -1);
        if (act === 'remove') changeQty(id, -999);
    });

    $('applyPromoBtn')?.addEventListener('click', applyPromo);
    $('checkoutBtn')?.addEventListener('click', openCheckout);

    $('closeCheckout')?.addEventListener('click', () => { $('checkoutModal').classList.remove('open'); showCookieBanner(); });
    $('checkoutModal')?.addEventListener('click', e => { if (e.target === $('checkoutModal')) { $('checkoutModal').classList.remove('open'); showCookieBanner(); } });
    $('payBtn')?.addEventListener('click', submitOrder);

    $('openMapBtn')?.addEventListener('click', async () => {
        $('mapModal').classList.add('open');
        $('pickupSearchInput').value = '';
        await loadPickupPointsForMap();
        renderPickupListForMap();
    });
    $('pickupSearchInput')?.addEventListener('input', (e) => {
        renderPickupListForMap(e.target.value);
    });

    $('closeMapModal')?.addEventListener('click', () => $('mapModal').classList.remove('open'));
    $('mapModal')?.addEventListener('click', e => { if (e.target === $('mapModal')) $('mapModal').classList.remove('open'); });
    $('pickupPointsList')?.addEventListener('click', e => {
        const row = e.target.closest('[data-pickup-id]');
        if (row) selectPickup(row.dataset.pickupId);
    });

    $('closePage')?.addEventListener('click', () => { $('pageModal').classList.remove('open'); showCookieBanner(); });
    $('pageModal')?.addEventListener('click', e => { if (e.target === $('pageModal')) { $('pageModal').classList.remove('open'); showCookieBanner(); } });

    $('profileModal')?.addEventListener('click', e => { if (e.target === $('profileModal')) { $('profileModal').classList.remove('open'); showCookieBanner(); } });
    document.querySelectorAll('[data-profile-tab]').forEach(btn => btn.addEventListener('click', () => switchProfileTab(btn.dataset.profileTab)));

    $('logoutFromProfile')?.addEventListener('click', () => { $('profileModal').classList.remove('open'); $('confirmModal').classList.add('open'); });
    $('confirmYes')?.addEventListener('click', () => { Auth.logout(); updateAuthButton(); $('confirmModal').classList.remove('open'); toast('Вы вышли'); showCookieBanner(); });
    $('confirmNo')?.addEventListener('click', () => $('confirmModal').classList.remove('open'));
    $('confirmModal')?.addEventListener('click', e => { if (e.target === $('confirmModal')) $('confirmModal').classList.remove('open'); });

    $('reviewSubmit')?.addEventListener('click', submitReview);
    initReviewStars();

    const cookieCheck = $('cookieAgreeCheck'), cookieBtn = $('cookieAccept');
    if (cookieCheck && cookieBtn) {
        cookieCheck.addEventListener('change', () => { cookieBtn.disabled = !cookieCheck.checked; });
        cookieBtn.addEventListener('click', () => { Store.setCookieOk(); hideCookieBanner(); });
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    window.cookieBannerEl = document.getElementById('cookieBanner');
    if (window.cookieBannerEl && !Store.getCookieOk() && Store.getSession()) window.cookieBannerEl.style.display = 'flex';

    bindEvents();
    updateBadges();
    updateAuthButton();
    initToTop();
    await loadSettings();
    await loadCatalog();
});

function sortMedia(media) {
    if (!Array.isArray(media)) return [];
    return [...media].sort((a, b) => {
        if (a.type === 'video' && b.type !== 'video') return -1;
        if (a.type !== 'video' && b.type === 'video') return 1;
        return 0;
    });
}