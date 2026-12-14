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
    reviewRating: 5,
    isProfilePickup: false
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
    
    const slides = arr.map(m => `
        <div class="media-slide">
            ${m.type === 'video'
                ? `<video src="${esc(m.url)}" muted autoplay loop playsinline class="product-img"></video>`
                : `<img class="product-img" src="${esc(m.url)}" alt="${esc(p.name)}">`}
        </div>
    `);

    const firstClone = slides[0];
    const lastClone = slides[slides.length - 1];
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
        
       const avgRating = p.avg_rating || 5.0;
const reviewsCount = p.reviews_count || 0;
        return `
        <article class="product-card" data-id="${p.id}">
            <div class="product-media" data-action="quickview" style="cursor:pointer;">${renderMediaHtml(p.media, p)}</div>
            <div class="product-info">
                <span class="product-category">${esc(p.category || '')}</span>
                <h3 class="product-name">${esc(p.name)}</h3>
                
                <div style="font-size:10px; color:var(--success); margin:2px 0;">🚚 СДЭК от 2 дней</div>
                
                <div class="product-bottom">
                    <div class="product-price">
                        ${p.old_price && p.old_price > p.price 
                            ? `<span class="new-price">${price(p.price)}</span> <s class="old-price">${price(p.old_price)}</s>` 
                            : price(p.price)}
                    </div>
                    <div class="product-actions">
                        <button class="btn-add-cart" data-action="add" title="В корзину">
                            <img src="images/cart.png" alt="В корзину">
                        </button>
                        <button class="btn-comment" data-action="reviews" title="Отзывы">
                            <img src="images/coment.png" alt="Отзывы">
                        </button>
                        <div class="product-rating" title="Рейтинг" style="cursor:pointer;" onclick="openReviewModal(${p.id})">
    ${'★'.repeat(Math.round(avgRating))}${'☆'.repeat(5 - Math.round(avgRating))}
    <span style="font-size:10px; color:var(--text-3); margin-left:2px;">(${reviewsCount})</span>
</div>
                    </div>
                </div>
            </div>
        </article>`;
    }).join('');

    renderPagination();
    const noRes = $('noResults');
    if (noRes) noRes.hidden = list.length > 0;
    updateBadges();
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

// ИСПРАВЛЕННЫЙ РАСЧЕТ ПРОМОКОДОВ (процент и фикс)
function cartTotals() {
    const cart = Store.getCart();
    const selectedItems = cart.filter(i => state.selectedCartIds.includes(i.id));
    const items = selectedItems.reduce((s, i) => s + i.quantity, 0);
    const total = selectedItems.reduce((s, i) => s + i.quantity * i.price, 0);
    
    let discount = 0;
    if (state.promo) {
        discount = state.promo.type === 'percent' 
            ? Math.round(total * state.promo.value / 100) 
            : Math.min(state.promo.value, total);
    }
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

    // Отправляем просмотр на сервер
    fetch('/api/products/' + id + '/view', { method: 'POST' }).catch(() => {});

    const variants = (p.variants && p.variants.length) ? p.variants : [p];
    const current = variants[0];
    const avgRating = p.avg_rating || 5.0;
const reviewsCount = p.reviews_count || 0;
    // Похожие товары
    // Блок рекомендаций (загружается асинхронно)
const similarHtml = `
    <div id="similarBlock" style="margin-top:12px; border-top:1px solid var(--border); padding-top:8px; display:none;">
        <h4 style="font-size:12px; color:var(--text-3); margin-bottom:4px;">С этим часто покупают</h4>
        <div id="similarList" style="display:flex; flex-direction:column; gap:4px;"></div>
    </div>
`;

    $('quickViewBody').innerHTML = `
        <div class="quick-view-body">
            <div class="qv-media" id="qvMedia">
                <div class="media-container">
                    <div class="media-track" style="transform: translateX(-100%);">
                        ${(() => {
                            const arr = (current.media || p.media) || [{ type: 'image', url: p.image || 'images/placeholder.png' }];
                            const slides = arr.map(m => `
                                <div class="media-slide">
                                    ${m.type === 'video'
                                        ? `<video src="${esc(m.url)}" muted autoplay loop playsinline class="product-img"></video>`
                                        : `<img class="product-img" src="${esc(m.url)}" alt="${esc(p.name)}">`}
                                </div>
                            `);
                            const firstClone = slides[0];
                            const lastClone = slides[slides.length - 1];
                            return [lastClone, ...slides, firstClone].join('');
                        })()}
                    </div>
                </div>
            </div>
            <div class="quick-view-info">
                <span class="product-category">${esc(current.category || p.category || '')}</span>
                <h2 style="color:#fff;">${esc(current.name || p.name)}</h2>
                <div class="product-price" style="font-size:24px;">${price(current.price || p.price)}</div>
                
                <div class="qv-rating" style="margin:8px 0; color:var(--accent); cursor:pointer;" onclick="openReviewModal(${p.id})" title="Посмотреть отзывы">
    ${'★'.repeat(Math.round(avgRating))}${'☆'.repeat(5 - Math.round(avgRating))}
    <span style="font-size:12px; color:var(--text-3);">(${reviewsCount} отзывов)</span>
</div>
                
                <div class="qv-sizes" style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:8px;">
                    ${(current.sizes || []).map(s => `<button class="btn-ghost qv-size" data-size="${esc(s)}" style="padding:4px 8px; font-size:12px;">${esc(s)}</button>`).join('')}
                </div>
                
                <div class="qv-description" style="color:var(--text-2); font-size:14px; flex:1; overflow-y:auto; max-height: 120px; padding-right:4px;">
                    ${esc(current.description || p.description || '')}
                </div>
                
                <div style="display:flex; gap:6px; margin-top:8px;">
                    <button class="btn-accent btn-add-cart" data-qv-add="${p.id}" title="В корзину" style="flex:1;">
                        <img src="images/cart.png" alt="В корзину">
                    </button>
                    <button class="btn-ghost" style="flex:1; font-size:12px;" onclick="window.open('https://t.me/mirozak', '_blank')">
                        💬 Поддержка
                    </button>
                </div>
                
                ${similarHtml}
            </div>
        </div>`;
    $('quickViewModal').classList.add('open');
// Загружаем рекомендации
fetch(`/api/products/${p.id}/similar`)
    .then(r => r.json())
    .then(list => {
        if (!list || !list.length) return;
        const block = document.getElementById('similarBlock');
        const container = document.getElementById('similarList');
        if (!block || !container) return;
        
        container.innerHTML = list.map(s => `
            <div style="display:flex; gap:8px; align-items:center; padding:4px; cursor:pointer; border-radius:6px; transition:background 0.2s;" 
                 onmouseover="this.style.background='var(--bg-3)'" 
                 onmouseout="this.style.background='none'"
                 onclick="openQuickView(${s.id})">
                <img src="${esc(s.image || 'images/placeholder.png')}" style="width:36px; height:36px; object-fit:cover; border-radius:4px;">
                <div style="flex:1;">
                    <div style="font-size:12px; color:#fff;">${esc(s.name)}</div>
                    <div style="font-size:11px; color:var(--accent);">${price(s.price)}</div>
                </div>
            </div>
        `).join('');
        block.style.display = 'block';
    })
    .catch(() => {});
    // Свайп для картинок в быстром просмотре
    let qvStartX = 0;
    let qvMediaIndex = 1;
    const qvMedia = $('qvMedia');
    const qvTrack = qvMedia.querySelector('.media-track');
    const qvArr = (current.media || p.media) || [{ type: 'image', url: p.image || 'images/placeholder.png' }];
    const qvTotal = qvArr.length;

    const onQvStart = (e) => {
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        qvStartX = clientX;
        if (qvTrack) qvTrack.style.transition = 'none';
    };

    const onQvEnd = (e) => {
        const clientX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
        const diff = qvStartX - clientX;
        if (qvTrack) qvTrack.style.transition = 'transform 0.3s ease-in-out';
        
        if (Math.abs(diff) > 20) {
            if (diff > 0) {
                qvMediaIndex++;
                if (qvMediaIndex > qvTotal) {
                    qvTrack.style.transform = `translateX(-${qvMediaIndex * 100}%)`;
                    setTimeout(() => {
                        qvTrack.style.transition = 'none';
                        qvTrack.style.transform = `translateX(-100%)`;
                        qvMediaIndex = 1;
                        setTimeout(() => qvTrack.style.transition = 'transform 0.3s ease-in-out', 50);
                    }, 300);
                    return;
                }
            } else {
                qvMediaIndex--;
                if (qvMediaIndex < 0) {
                    qvTrack.style.transform = `translateX(-${qvMediaIndex * 100}%)`;
                    setTimeout(() => {
                        qvTrack.style.transition = 'none';
                        qvTrack.style.transform = `translateX(-${qvTotal * 100}%)`;
                        qvMediaIndex = qvTotal;
                        setTimeout(() => qvTrack.style.transition = 'transform 0.3s ease-in-out', 50);
                    }, 300);
                    return;
                }
            }
            qvTrack.style.transform = `translateX(-${qvMediaIndex * 100}%)`;
        } else {
            qvTrack.style.transform = `translateX(-${qvMediaIndex * 100}%)`;
        }
    };

    qvMedia.addEventListener('touchstart', onQvStart, { passive: true });
    qvMedia.addEventListener('touchend', onQvEnd);
    qvMedia.addEventListener('mousedown', onQvStart);
    qvMedia.addEventListener('mouseup', onQvEnd);
}

function renderPage(key) {
    hideCookieBanner();
    const pages = Store.getPages();
    let page = pages[key] || '';
    if (key === 'contacts') {
        const s = state.settings;
        page = `<p><b>Компания:</b> ${esc(s.legalName || '')}</p><p><b>ИНН:</b> ${esc(s.inn || '')}</p><p><b>Email:</b> ${esc(s.email || '')}</p><p><b>Телефон:</b> ${esc(s.phone || '')}</p><p><b>Адрес:</b> ${esc(s.address || '')}</p>`;
    }
      if (key === 'faq') {
        page = (pages.faq || '') + '<br><br>' + (pages.delivery || '');
    }
    const titles = { about: 'О нас', delivery: 'Доставка и оплата', faq: 'Часто спрашивают', offer: 'Публичная оферта', privacy: 'Политика конфиденциальности', 'personal-data': 'Обработка персональных данных', contacts: 'Контакты' };
    $('pageBody').innerHTML = `<h2 class="modal-title" style="margin-bottom:12px;">${titles[key] || key}</h2><div style="color:var(--text-2); font-size:14px; line-height:1.7;">${page}</div>`;
    $('pageModal').classList.add('open');

    $('pageBody').querySelectorAll('.faq-q').forEach(btn => {
        btn.addEventListener('click', () => {
            const item = btn.closest('.faq-item');
            if (item) item.classList.toggle('open');
        });
    });
}

function openCheckout() {
    if (!Auth.isLoggedIn()) { toast('Войдите в аккаунт', 'error'); toggleCart(false); window.location.href = 'login.html'; return; }
    hideCookieBanner();
    
    const saved = localStorage.getItem('saved_pickup');
    if (saved) {
        const p = JSON.parse(saved);
        state.selectedPickup = p;
        $('checkoutPickupId').value = p.id;
        $('checkoutPickupTitle').textContent = `${p.city}, ${p.name || 'ПВЗ'}`;
        $('checkoutPickupAddress').textContent = p.address;
    } else {
        state.selectedPickup = null;
        $('checkoutPickupId').value = '';
        $('checkoutPickupTitle').textContent = 'Пункт выдачи не выбран';
        $('checkoutPickupAddress').textContent = 'Нажмите на карту';
    }
    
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
            
            const userCity = localStorage.getItem('user_city');
            const filteredPoints = userCity 
                ? state.pickupPoints.filter(p => (p.city || '').toLowerCase().includes(userCity.toLowerCase()))
                : state.pickupPoints;

            filteredPoints.forEach(point => {
                if (!point.lat || !point.lng) return;
                const isRussia = (
                    (point.lat >= 41 && point.lat <= 82 && point.lng >= 19 && point.lng <= 180) ||
                    (point.lat >= 54 && point.lat <= 56 && point.lng >= 19 && point.lng <= 23)
                );
                if (!isRussia) return;

                hasPoints = true;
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

            if (hasPoints && filteredPoints[0]?.lat) {
                map.setCenter([filteredPoints[0].lat, filteredPoints[0].lng], 10);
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
    const userCity = localStorage.getItem('user_city');
    
    let filtered = state.pickupPoints;
    if (query) {
        filtered = filtered.filter(p => 
            (p.city || '').toLowerCase().includes(query) || 
            (p.address || '').toLowerCase().includes(query)
        );
    } else if (userCity) {
        filtered = filtered.filter(p => (p.city || '').toLowerCase().includes(userCity.toLowerCase()));
    }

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
    
    if (state.isProfilePickup) {
        localStorage.setItem('saved_pickup', JSON.stringify(p));
        state.isProfilePickup = false;
        $('mapModal').classList.remove('open');
        loadProfileSettings();
        toast('Ваш ПВЗ сохранён', 'success');
    } else {
        state.selectedPickup = p;
        $('checkoutPickupId').value = p.id;
        $('checkoutPickupTitle').textContent = `${p.city}, ${p.name || 'ПВЗ'}`;
        $('checkoutPickupAddress').textContent = p.address;
        $('mapModal').classList.remove('open');
        toast('Пункт выдачи выбран', 'success');
    }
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
    $('profileSettings').style.display = tab === 'settings' ? 'block' : 'none';
    if (tab === 'orders') loadMyOrders();
    if (tab === 'settings') loadProfileSettings();
}

function loadProfileSettings() {
    const box = $('savedPickupInfo');
    const label = $('pickupLabel');
    if (!box) return;
    
    const saved = localStorage.getItem('saved_pickup');
    if (saved) {
        const p = JSON.parse(saved);
        if (label) label.textContent = 'Ваш ПВЗ:';
        box.innerHTML = `
            <div style="background:var(--bg-3); padding:8px; border-radius:8px; font-size:12px;">
                <b style="color:#fff;">${esc(p.city)}, ${esc(p.name || 'ПВЗ')}</b><br>
                <span style="color:var(--text-2);">${esc(p.address)}</span>
            </div>
        `;
    } else {
        if (label) label.textContent = 'Укажите ПВЗ CDEK';
        box.innerHTML = '';
    }
    
    $('changePickupBtn')?.addEventListener('click', () => {
        state.isProfilePickup = true;
        const container = $('profileMapContainer');
        if (container.style.display === 'none') {
            container.style.display = 'block';
            initProfileMap();
        } else {
            container.style.display = 'none';
        }
    });
}

function initProfileMap() {
    if (typeof ymaps === 'undefined') return;
    const loader = $('profileMapLoader');
    if (loader) loader.style.display = 'flex';

    const createMap = () => {
        if (typeof ymaps.Clusterer === 'undefined') {
            setTimeout(createMap, 100);
            return;
        }

        ymaps.ready(() => {
            const map = new ymaps.Map('profilePickupMap', {
                center: [55.75, 37.61],
                zoom: 5,
                controls: ['zoomControl']
            });

            const clusterer = new ymaps.Clusterer({
                clusterIcons: [{ href: 'images/cluster.png', size: [40, 40], offset: [-20, -20] }],
                clusterIconContentLayout: ymaps.templateLayoutFactory.createClass(
                    '<div style="color:#000;font-weight:bold;font-size:13px;display:flex;align-items:center;justify-content:center;width:40px;height:40px;">$[properties.geoObjects.length]</div>'
                ),
                groupByCoordinates: false
            });

            let hasPoints = false;
            const geoObjects = [];
            
            const userCity = localStorage.getItem('user_city');
            const filteredPoints = userCity 
                ? state.pickupPoints.filter(p => (p.city || '').toLowerCase().includes(userCity.toLowerCase()))
                : state.pickupPoints;

            filteredPoints.forEach(point => {
                if (!point.lat || !point.lng) return;
                const isRussia = (
                    (point.lat >= 41 && point.lat <= 82 && point.lng >= 19 && point.lng <= 180) ||
                    (point.lat >= 54 && point.lat <= 56 && point.lng >= 19 && point.lng <= 23)
                );
                if (!isRussia) return;

                hasPoints = true;
                const placemark = new ymaps.Placemark([point.lat, point.lng], {
                    balloonContent: `<b>${esc(point.city)}</b><br>${esc(point.address)}<br><span style="color:gray">${esc(point.name || 'ПВЗ')}</span>`,
                    hintContent: `${esc(point.city)}, ${esc(point.address)}`
                }, {
                    iconLayout: 'default#image',
                    iconImageHref: 'images/marker.png',
                    iconImageSize: [32, 32],
                    iconImageOffset: [-16, -32]
                });

                placemark.events.add('click', () => { 
                    state.isProfilePickup = true;
                    selectPickup(point.id);
                });
                geoObjects.push(placemark);
            });

            if (geoObjects.length > 0) {
                clusterer.add(geoObjects);
                map.geoObjects.add(clusterer);
            }

            if (hasPoints && filteredPoints[0]?.lat) {
                map.setCenter([filteredPoints[0].lat, filteredPoints[0].lng], 10);
            }

            setTimeout(() => {
                if (loader) loader.style.display = 'none';
            }, 500);
        });
    };

    createMap();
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
            <div class="order-card" style="margin-bottom:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="toggleOrderDetails(${o.id})">
                    <div>
                        <h4>Заказ №${o.id} · ${price(o.total)}</h4>
                        <div style="color:var(--text-3); font-size:12px;">${new Date(o.createdAt || o.created_at).toLocaleDateString('ru-RU')}</div>
                        <div class="order-status ${o.payment_status}">${labels[o.payment_status] || o.payment_status} · ${statusLabels[o.status] || o.status}</div>
                    </div>
                    <span style="font-size:18px;">▼</span>
                </div>
                <div id="orderDetails-${o.id}" style="display:none; margin-top:8px;">
                    ${(o.items || []).map(item => `
                        <div style="display:flex; gap:8px; align-items:center; padding:6px; border-bottom:1px solid var(--border);">
                            <img src="${item.image || 'images/placeholder.png'}" style="width:40px; height:40px; border-radius:4px; object-fit:cover;">
                            <div style="flex:1;">
                                <div style="font-size:12px; color:#fff;">${esc(item.name)}</div>
                                <div style="color:var(--accent); font-size:12px;">${price(item.price)}</div>
                            </div>
                            ${o.status === 'arrived' || o.status === 'done' 
                                ? `<button class="btn-accent" onclick="openWriteReviewModal(${item.id})">Оставить отзыв</button>` 
                                : ''}
                        </div>
                    `).join('')}
                </div>
            </div>`).join('');
    } catch (e) { box.innerHTML = '<p style="color:var(--danger);">Ошибка загрузки</p>'; }
}

window.toggleOrderDetails = function(id) {
    const el = document.getElementById('orderDetails-' + id);
    if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
};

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
        if (e.target.closest('[data-action="reviews"]')) {
            openReviewModal(id); // <--- Открываем модалку отзывов
        }
    });

    // Свайп картинок на карточке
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

        if (Math.abs(diff) > 20) {
            const p = state.products.find(x => x.id === Number(currentCard.dataset.id));
            const sorted = sortMedia(p?.media);
            if (sorted.length < 2) return;

            let idx = Number(mediaBox.dataset.mediaIndex || 1);
            
            if (diff > 0) {
                idx++;
                if (idx > sorted.length) {
                    track.style.transform = `translateX(-${idx * 100}%)`;
                    setTimeout(() => {
                        track.style.transition = 'none';
                        track.style.transform = `translateX(-100%)`;
                        mediaBox.dataset.mediaIndex = 1;
                        setTimeout(() => track.style.transition = 'transform 0.3s ease-in-out', 50);
                    }, 300);
                    return;
                }
            } else {
                idx--;
                if (idx < 0) {
                    track.style.transform = `translateX(-${idx * 100}%)`;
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
        if (state.pickupPoints.length) {
            initPickupMap();
        }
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

    // Модалка города
    if (!localStorage.getItem('user_city')) {
        setTimeout(() => $('cityModal')?.classList.add('open'), 1000);
    }

    let cityTimeout = null;
    $('cityInput')?.addEventListener('input', (e) => {
        clearTimeout(cityTimeout);
        const query = e.target.value.trim();
        const box = $('citySuggestions');
        if (query.length < 2) { box.style.display = 'none'; return; }

        cityTimeout = setTimeout(async () => {
            try {
                const url = `https://geocode-maps.yandex.ru/1.x/?apikey=d4ff7a48-1bd1-4139-976e-9c8ed522893d&geocode=${encodeURIComponent(query)}&format=json&limit=5&kind=locality`;
                const res = await fetch(url);
                const data = await res.json();
                const items = data.response.GeoObjectCollection.featureMember;
                
                if (!items.length) { box.style.display = 'none'; return; }
                
                box.innerHTML = items.map(item => {
                    const geo = item.GeoObject;
                    const name = geo.name;
                    const full = geo.description ? `${name}, ${geo.description}` : name;
                    return `<div class="city-suggestion" data-city="${esc(name)}" style="padding:8px; cursor:pointer; font-size:13px; border-bottom:1px solid var(--border);">${esc(full)}</div>`;
                }).join('');
                box.style.display = 'block';
                
                box.querySelectorAll('.city-suggestion').forEach(el => {
                    el.addEventListener('click', () => {
                        $('cityInput').value = el.dataset.city;
                        box.style.display = 'none';
                    });
                });
            } catch (err) { box.style.display = 'none'; }
        }, 300);
    });

    $('saveCityBtn')?.addEventListener('click', () => {
        const city = $('cityInput').value.trim();
        if (!city) return;
        localStorage.setItem('user_city', city);
        $('cityModal').classList.remove('open');
        toast('Город сохранён: ' + city, 'success');
        if (state.pickupPoints.length) {
            initPickupMap();
            renderPickupListForMap();
        }
    });

    const cookieCheck = $('cookieAgreeCheck'), cookieBtn = $('cookieAccept');
    if (cookieCheck && cookieBtn) {
        cookieCheck.addEventListener('change', () => { cookieBtn.disabled = !cookieCheck.checked; });
        cookieBtn.addEventListener('click', () => { Store.setCookieOk(); hideCookieBanner(); });
    }
}

// === ФУНКЦИИ ДЛЯ ОТЗЫВОВ (ЧТЕНИЕ) ===
async function openReviewModal(productId) {
    const modal = document.getElementById('reviewModal');
    const list = document.getElementById('reviewsList');
    
    modal.classList.add('open');
    list.innerHTML = '<p style="color:var(--text-3); font-size:12px; text-align:center;">Загрузка...</p>';

    try {
        const res = await fetch(`/api/comments?productId=${productId}`);
        const reviews = await res.json();
        
        if (!reviews.length) {
            list.innerHTML = '<p style="color:var(--text-3); font-size:12px; text-align:center;">Отзывов пока нет.</p>';
            return;
        }

        list.innerHTML = reviews.map(r => {
            const imgs = (r.images || []).map(img => `<img src="${esc(img)}" style="width:50px; height:50px; object-fit:cover; border-radius:4px; margin-right:4px; margin-top:4px;">`).join('');
            return `
                <div style="border-bottom:1px solid var(--border); padding:8px 0;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <b style="font-size:13px; color:#fff;">${esc(r.user_name || 'Аноним')}</b>
                        <span style="color:var(--accent); font-size:12px;">${DFUtil.stars(r.rating)}</span>
                    </div>
                    <p style="font-size:13px; color:var(--text-2); margin:4px 0;">${esc(r.text)}</p>
                    <div style="display:flex; flex-wrap:wrap;">${imgs}</div>
                </div>
            `;
        }).join('');
    } catch (e) {
        list.innerHTML = '<p style="color:var(--danger); font-size:12px;">Ошибка загрузки отзывов</p>';
    }
}

// Закрытие модалки отзывов
document.addEventListener('click', (e) => {
    if (e.target.id === 'closeReviewModal' || e.target.id === 'reviewModal') {
        document.getElementById('reviewModal').classList.remove('open');
    }
});

// === ФУНКЦИИ ДЛЯ ОТЗЫВОВ (НАПИСАНИЕ) ===
let currentWriteProductId = null;

function openWriteReviewModal(productId) {
    currentWriteProductId = productId;
    const modal = document.getElementById('reviewModal');
    const list = document.getElementById('reviewsList');
    
    modal.classList.add('open');
    
    list.innerHTML = `
        <div id="reviewFormContainer">
            <h3 style="font-size:14px; margin-bottom:8px; color:#fff;">Оставить отзыв</h3>
            <div class="form-row">
                <label style="font-size:12px;">Оценка</label>
                <div id="ratingStars" style="display:flex; gap:4px; font-size:24px; color:var(--text-3); cursor:pointer;">
                    <span data-star="1">★</span>
                    <span data-star="2">★</span>
                    <span data-star="3">★</span>
                    <span data-star="4">★</span>
                    <span data-star="5">★</span>
                </div>
                <input type="hidden" id="reviewRating" value="5">
            </div>
            <div class="form-row">
                <label style="font-size:12px;">Текст отзыва *</label>
                <textarea id="reviewText" class="input" rows="3" placeholder="Расскажите о товаре..."></textarea>
            </div>
            <div class="form-row">
                <label style="font-size:12px;">Фото (до 3 шт)</label>
                <div style="display:flex; align-items:center; gap:8px;">
                    <input type="file" id="reviewImages" accept="image/*" multiple hidden>
                    <button type="button" class="btn-ghost" onclick="document.getElementById('reviewImages').click()" style="width:36px; height:36px; padding:0; display:flex; align-items:center; justify-content:center;">
                        <img src="images/galerey.png" alt="Галерея" style="width:20px; height:20px; object-fit:contain;">
                    </button>
                    <span id="reviewFileName" style="font-size:12px; color:var(--text-3);">Файл не выбран</span>
                </div>
                <div id="reviewImagesPreview" style="display:flex; gap:4px; margin-top:4px; flex-wrap: wrap;"></div>
            </div>
            <button class="btn-accent full" id="submitReviewBtn" style="padding:8px;">Отправить отзыв</button>
        </div>
    `;
    
    updateRatingStars(5);
    
    document.querySelectorAll('#ratingStars span').forEach(star => {
        star.addEventListener('click', () => {
            const val = Number(star.dataset.star);
            document.getElementById('reviewRating').value = val;
            updateRatingStars(val);
        });
    });

    document.getElementById('reviewImages')?.addEventListener('change', (e) => {
        const preview = document.getElementById('reviewImagesPreview');
        const nameEl = document.getElementById('reviewFileName');
        preview.innerHTML = '';
        const files = Array.from(e.target.files).slice(0, 3);
        if (files.length > 0) {
            if (nameEl) nameEl.textContent = files.map(f => f.name).join(', ');
            files.forEach(file => {
                const url = URL.createObjectURL(file);
                const img = document.createElement('img');
                img.src = url;
                img.style.width = '40px';
                img.style.height = '40px';
                img.style.objectFit = 'cover';
                img.style.borderRadius = '4px';
                preview.appendChild(img);
            });
        } else {
            if (nameEl) nameEl.textContent = 'Файл не выбран';
        }
    });

    document.getElementById('submitReviewBtn')?.addEventListener('click', async () => {
        const text = document.getElementById('reviewText').value.trim();
        const rating = Number(document.getElementById('reviewRating').value);
        const files = document.getElementById('reviewImages').files;
        
        if (text.length < 3) { toast('Напишите отзыв (минимум 3 символа)', 'error'); return; }
        
        const btn = document.getElementById('submitReviewBtn');
        btn.disabled = true;
        btn.textContent = 'Отправка...';

        try {
            const images = [];
            for (const file of Array.from(files).slice(0, 3)) {
                const fd = new FormData();
                fd.append('file', file);
                const upRes = await fetch('/api/upload', { method: 'POST', headers: Store.authHeaders(), body: fd });
                const upData = await upRes.json();
                if (upData.success) images.push(upData.url);
            }

            const res = await fetch('/api/comments', {
                method: 'POST',
                headers: Object.assign({ 'Content-Type': 'application/json' }, Store.authHeaders()),
                body: JSON.stringify({ productId: currentWriteProductId, text, rating, images })
            });
            const data = await res.json();
            
            if (data.success) {
                toast('Отзыв отправлен на модерацию', 'success');
                document.getElementById('reviewModal').classList.remove('open');
            } else {
                toast(data.error || 'Ошибка отправки', 'error');
            }
        } catch (e) {
            toast('Ошибка сети', 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Отправить отзыв';
        }
    });
}

function updateRatingStars(rating) {
    document.querySelectorAll('#ratingStars span').forEach(star => {
        star.style.color = Number(star.dataset.star) <= rating ? 'var(--accent)' : 'var(--text-3)';
    });
}

window.openReviewForProduct = function(productId) {
    openWriteReviewModal(productId);
};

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
// === АККОРДЕОН "ДОСТАВКА И ОПЛАТА" ===
document.addEventListener('DOMContentLoaded', () => {
    const toggleBtn = document.getElementById('deliveryToggle');
    const content = document.getElementById('deliveryContent');
    const arrow = document.getElementById('deliveryArrow');

    if (toggleBtn && content && arrow) {
        toggleBtn.addEventListener('click', () => {
            const isOpen = content.style.maxHeight && content.style.maxHeight !== '0px';
            
            if (isOpen) {
                // Закрываем
                content.style.maxHeight = '0px';
                content.style.opacity = '0';
                arrow.style.transform = 'rotate(0deg)';
            } else {
                // Открываем
                content.style.maxHeight = content.scrollHeight + 'px';
                content.style.opacity = '1';
                arrow.style.transform = 'rotate(180deg)';
            }
        });
    }
});