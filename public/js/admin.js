// admin.js — DropFlow
document.addEventListener('DOMContentLoaded', () => {
    if (!document.querySelector('.admin-page')) return;
    if (!Auth.isAdmin()) { window.location.href = 'login.html'; return; }
    document.getElementById('adminApp').hidden = false;
    document.getElementById('adminApp').style.display = 'grid';

    function compressImage(file, maxSide = 1600, quality = 0.85) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
                let { width, height } = img;
                const scale = Math.min(1, maxSide / Math.max(width, height));
                width = Math.round(width * scale); height = Math.round(height * scale);
                const canvas = document.createElement('canvas');
                canvas.width = width; canvas.height = height;
                canvas.getContext('2d').drawImage(img, 0, 0, width, height);
                canvas.toBlob(blob => {
                    URL.revokeObjectURL(url);
                    if (!blob) return reject(new Error('Не удалось сжать'));
                    resolve(new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
                }, 'image/jpeg', quality);
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Ошибка')); };
            img.src = url;
        });
    }

    initAdmin();

    async function initAdmin() {
        let products = [], orders = [], promos = [], users = [], pendingComments = [], categories = [];
        let currentPageKey = 'about';
        let orderFilter = 'all';
        let selectedProductForLink = null;
        let currentMedia = [];
        let currentVariants = [];

        const navItems = document.querySelectorAll('.admin-nav-item');
        const sections = document.querySelectorAll('.admin-section');
        const pageTitle = document.getElementById('adminPageTitle');
        const productModal = document.getElementById('productModal');
        const productForm = document.getElementById('productForm');
        const linkModal = document.getElementById('linkModal');
        const linkInput = document.getElementById('linkInput');
        const deleteLinkBtn = document.getElementById('deleteLinkBtn');
        const goToLinkBtn = document.getElementById('goToLinkBtn');
        const adminProductSearch = document.getElementById('adminProductSearch');

        async function api(url, options = {}) {
            const res = await fetch(url, Object.assign({}, options, { headers: Object.assign({ 'Content-Type': 'application/json' }, Store.authHeaders(), options.headers || {}) }));
            const data = await res.json().catch(() => ({}));
            if (res.status === 401) { Auth.logout(); window.location.href = 'login.html'; return data; }
            return data;
        }

        async function uploadFile(file) {
            const compressed = await compressImage(file);
            const fd = new FormData(); fd.append('file', compressed);
            const res = await fetch('/api/upload', { method: 'POST', headers: Store.authHeaders(), body: fd });
            return res.json();
        }

        function showConfirmModal(text, onConfirm) {
            const modal = document.getElementById('confirmAdminModal');
            const textEl = document.getElementById('confirmAdminText');
            const yesBtn = document.getElementById('confirmAdminYes');
            const noBtn = document.getElementById('confirmAdminNo');
            textEl.textContent = text; modal.classList.add('open');
            const handleYes = () => { modal.classList.remove('open'); cleanup(); onConfirm(); };
            const handleNo = () => { modal.classList.remove('open'); cleanup(); };
            const cleanup = () => { yesBtn.removeEventListener('click', handleYes); noBtn.removeEventListener('click', handleNo); };
            yesBtn.addEventListener('click', handleYes); noBtn.addEventListener('click', handleNo);
        }

        async function loadData() {
            try {
                await Store.refreshServerData();
                products = await (await fetch('/api/products')).json();
                orders = await api('/api/orders');
                categories = await (await fetch('/api/categories')).json();
                promos = await api('/api/promos');
                users = await api('/api/users');
                pendingComments = await api('/api/comments/pending');
            } catch (e) { console.error(e); }

            renderProducts(); renderOrders(); renderPromos(); renderUsers();
            renderCategoriesList(); loadPageEditor(); loadSettings();
            loadBanner(); loadPickup(); renderPendingComments(); updateCategoriesSelect();
        }

        function updateCategoriesSelect() {
            const select = document.getElementById('productCategorySelect');
            if (select) select.innerHTML = categories.map(c => `<option value="${DFUtil.escapeHtml(c.name)}">${DFUtil.escapeHtml(c.name)}</option>`).join('');
        }

        function renderCategoriesList() {
            const container = document.getElementById('adminCategoriesList');
            if (!container) return;
            container.innerHTML = categories.map(c => `
                <div style="background:var(--bg-3); padding:4px 8px; border-radius:6px; font-size:12px; display:flex; gap:4px; align-items:center;">
                    ${DFUtil.escapeHtml(c.name)}
                    <button class="icon-btn danger" data-del-cat="${c.id}" style="font-size:10px; width:20px; height:20px;"><img src="images/delete.png" style="width:12px;height:12px;"></button>
                </div>
            `).join('');
            container.querySelectorAll('[data-del-cat]').forEach(b => b.addEventListener('click', () => {
                showConfirmModal('Удалить категорию?', async () => {
                    await api('/api/categories/' + b.dataset.delCat, { method: 'DELETE' });
                    await loadData();
                });
            }));
        }

        document.getElementById('addCategoryBtn')?.addEventListener('click', async () => {
            const input = document.getElementById('newCategoryInput');
            const name = input.value.trim(); if (!name) return;
            await api('/api/categories', { method: 'POST', body: JSON.stringify({ name }) });
            input.value = ''; await loadData();
        });

        function renderMediaPreview() {
            const box = document.getElementById('mediaPreview');
            if (!box) return;
            box.innerHTML = currentMedia.map((m, i) => `
                <div style="position:relative; width:60px; height:60px; border-radius:6px; overflow:hidden; border:1px solid var(--border);">
                    ${m.type === 'video' ? `<video src="${m.url}" style="width:100%;height:100%;object-fit:cover;" muted></video>` : `<img src="${m.url}" style="width:100%;height:100%;object-fit:cover;">`}
                    <button type="button" data-del-media="${i}" style="position:absolute;top:0;right:0;background:rgba(0,0,0,0.6);color:#fff;border:none;width:16px;height:16px;font-size:10px;"><img src="images/delete.png" style="width:100%;height:100%;"></button>
                </div>
            `).join('');
            box.querySelectorAll('[data-del-media]').forEach(b => b.addEventListener('click', () => { currentMedia.splice(Number(b.dataset.delMedia), 1); renderMediaPreview(); }));
        }

        document.getElementById('mediaFile')?.addEventListener('change', async (e) => {
            const files = Array.from(e.target.files);
            for (const file of files) {
                if (file.type.startsWith('video')) {
                    const fd = new FormData(); fd.append('file', file);
                    const res = await fetch('/api/upload', { method: 'POST', headers: Store.authHeaders(), body: fd });
                    const data = await res.json();
                    if (data.success) currentMedia.push({ type: 'video', url: data.url });
                } else {
                    const data = await uploadFile(file);
                    if (data.success) currentMedia.push({ type: 'image', url: data.url });
                }
            }
            renderMediaPreview();
        });

        function renderVariants() {
            const box = document.getElementById('variantsList');
            if (!box) return;
            box.innerHTML = currentVariants.map((v, i) => `
                <div style="background:var(--bg-3); padding:6px; border-radius:6px; margin-bottom:6px;">
                    <div style="display:flex; gap:4px; margin-bottom:4px;">
                        <input type="text" value="${DFUtil.escapeHtml(v.name || '')}" placeholder="Название (цвет/вид)" data-var-name="${i}" class="input" style="flex:1;">
                        <button type="button" data-del-var="${i}" class="btn-ghost" style="color:var(--danger); padding:4px 8px;"><img src="images/delete.png" style="width:14px;height:14px;"></button>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:4px; margin-bottom:4px;">
                        <input type="number" value="${v.price || 0}" placeholder="Цена" data-var-price="${i}" class="input">
                        <input type="text" value="${(v.sizes||[]).join(', ')}" placeholder="Размеры" data-var-sizes="${i}" class="input">
                        <select class="input select" data-var-category="${i}">
                            <option value="">Категория</option>
                            ${categories.map(c => `<option value="${DFUtil.escapeHtml(c.name)}" ${v.category === c.name ? 'selected' : ''}>${DFUtil.escapeHtml(c.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div style="display:flex; gap:4px; align-items:center;">
                        <input type="file" id="varMedia-${i}" accept="image/*,video/*" multiple hidden>
                        <button type="button" class="btn-ghost" onclick="document.getElementById('varMedia-${i}').click()" style="padding:4px; height:28px; width:28px;">
                            <img src="images/galerey.png" alt="Галерея" style="width:16px; height:16px; object-fit:contain;">
                        </button>
                        <div id="varMediaPreview-${i}" style="display:flex; gap:2px; flex-wrap:wrap;"></div>
                    </div>
                </div>
            `).join('');

            box.querySelectorAll('[data-var-name]').forEach(el => el.addEventListener('input', e => currentVariants[+e.target.dataset.varName].name = e.target.value));
            box.querySelectorAll('[data-var-price]').forEach(el => el.addEventListener('input', e => currentVariants[+e.target.dataset.varPrice].price = +e.target.value));
            box.querySelectorAll('[data-var-sizes]').forEach(el => el.addEventListener('input', e => currentVariants[+e.target.dataset.varSizes].sizes = e.target.value.split(',').map(s => s.trim()).filter(Boolean)));
            box.querySelectorAll('[data-var-category]').forEach(el => el.addEventListener('change', e => currentVariants[+e.target.dataset.varCategory].category = e.target.value));
            box.querySelectorAll('[data-del-var]').forEach(b => b.addEventListener('click', () => { currentVariants.splice(+b.dataset.delVar, 1); renderVariants(); }));

            currentVariants.forEach((v, i) => {
                const input = document.getElementById(`varMedia-${i}`);
                const preview = document.getElementById(`varMediaPreview-${i}`);
                if (!input || !preview) return;

                const renderVarMedia = () => {
                    preview.innerHTML = (v.media || []).map((m, mi) => `
                        <div style="position:relative; width:32px; height:32px; border-radius:4px; overflow:hidden; border:1px solid var(--border);">
                            ${m.type === 'video' ? `<video src="${m.url}" style="width:100%;height:100%;object-fit:cover;" muted></video>` : `<img src="${m.url}" style="width:100%;height:100%;object-fit:cover;">`}
                            <button type="button" data-del-var-media="${i}-${mi}" style="position:absolute;top:0;right:0;background:rgba(0,0,0,0.6);color:#fff;border:none;width:16px;height:16px;padding:0;"><img src="images/delete.png" style="width:100%;height:100%;"></button>
                        </div>
                    `).join('');
                    preview.querySelectorAll('[data-del-var-media]').forEach(b => b.addEventListener('click', () => {
                        const [vi, mi] = b.dataset.delVarMedia.split('-').map(Number);
                        currentVariants[vi].media.splice(mi, 1); renderVarMedia();
                    }));
                };
                renderVarMedia();

                input.addEventListener('change', async (e) => {
                    const files = Array.from(e.target.files);
                    if (!currentVariants[i].media) currentVariants[i].media = [];
                    for (const file of files) {
                        if (file.type.startsWith('video')) {
                            const fd = new FormData(); fd.append('file', file);
                            const res = await fetch('/api/upload', { method: 'POST', headers: Store.authHeaders(), body: fd });
                            const data = await res.json();
                            if (data.success) currentVariants[i].media.push({ type: 'video', url: data.url });
                        } else {
                            const data = await uploadFile(file);
                            if (data.success) currentVariants[i].media.push({ type: 'image', url: data.url });
                        }
                    }
                    renderVarMedia();
                });
            });
        }

        document.getElementById('addVariantBtn')?.addEventListener('click', () => {
            currentVariants.push({ name: '', price: 0, old_price: 0, media: [], sizes: [], category: '' });
            renderVariants();
        });

        function renderProducts() {
            const q = adminProductSearch ? adminProductSearch.value.trim().toLowerCase() : '';
            const list = products.filter(p => p.name.toLowerCase().includes(q));
            const container = document.getElementById('adminProductsList');
            if (!container) return;
            if (list.length === 0) { container.innerHTML = '<div style="font-size:12px; color:var(--text-3);">Товаров нет.</div>'; return; }

            container.innerHTML = list.map(p => {
                const firstMedia = (p.media && p.media[0]) || { type: 'image', url: p.image || 'https://via.placeholder.com/200?text=No+Img' };
                return `
                <div style="background:var(--bg-2); border:1px solid var(--border); border-radius:8px; padding:6px; position:relative;">
                    <div class="toggle-wrapper" title="Скрыть с главной">
                        <input type="checkbox" class="toggle-checkbox" data-hide-toggle="${p.id}" id="toggle-${p.id}" ${p.hidden ? 'checked' : ''}>
                        <label class="toggle-label" for="toggle-${p.id}">Скрыт</label>
                    </div>
                    ${p.is_new ? '<span class="product-badge" style="position:absolute; top:6px; left:6px; background:var(--success); color:#000; font-size:10px; font-weight:700; padding:2px 8px; border-radius:12px;">NEW</span>' : ''}
                    ${firstMedia.type === 'video'
                        ? `<video src="${DFUtil.escapeHtml(firstMedia.url)}" style="width:100%; height:90px; object-fit:cover; border-radius:4px; margin-bottom:4px;" muted></video>`
                        : `<img src="${DFUtil.escapeHtml(firstMedia.url)}" style="width:100%; height:90px; object-fit:cover; border-radius:4px; margin-bottom:4px;" onerror="this.src='https://via.placeholder.com/200?text=No+Img'">`}
                    <div style="font-size:10px; color:var(--accent);">${DFUtil.escapeHtml(p.category)}</div>
                    <div style="font-size:12px; font-weight:600; color:#fff; margin-bottom:2px;">${DFUtil.escapeHtml(p.name)}</div>
                    <div style="font-size:11px; color:var(--accent); margin-bottom:4px;">${DFUtil.formatPrice(p.price)}</div>
                    <div style="font-size:10px; color:var(--text-3); margin-bottom:4px;">👁️ ${p.views || 0} просмотров</div>
                    <div style="display:flex; gap:2px; align-items:center;">
                        <button class="btn-icon-admin" data-preview-product="${p.id}" title="Просмотр" style="width:26px; height:26px;"><img src="images/eye.png" style="width:12px;"></button>
                        <button class="btn-icon-admin" data-link-product="${p.id}" title="Ссылка" style="width:26px; height:26px;"><img src="images/link.png" style="width:12px;"></button>
                        <button class="btn-icon-admin" data-edit="${p.id}" title="Ред." style="width:26px; height:26px;"><img src="images/redact.png" style="width:12px;"></button>
                        <button class="btn-icon-admin danger" data-delete="${p.id}" title="Удал." style="width:26px; height:26px;"><img src="images/delete.png" style="width:12px;"></button>
                    </div>
                </div>
            `;
            }).join('');

            container.querySelectorAll('[data-hide-toggle]').forEach(t => t.addEventListener('change', async (e) => {
                const id = Number(e.target.dataset.hideToggle);
                const p = products.find(x => x.id === id);
                if (p) {
                    p.hidden = e.target.checked;
                    await api('/api/products', { method: 'POST', body: JSON.stringify({ ...p, id: p.id, oldPrice: p.old_price, is_new: !!p.is_new }) });
                }
            }));

            container.querySelectorAll('[data-preview-product]').forEach(btn => btn.addEventListener('click', () => {
                const p = products.find(x => x.id === Number(btn.dataset.previewProduct));
                if (p) {
                    const firstMedia = (p.media && p.media[0]) || { type: 'image', url: p.image || '' };
                    let mediaHtml = firstMedia.type === 'video'
                        ? `<video src="${DFUtil.escapeHtml(firstMedia.url)}" style="width:100%; height:150px; object-fit:cover; border-radius:6px; margin-bottom:8px;" muted autoplay loop></video>`
                        : `<img src="${DFUtil.escapeHtml(firstMedia.url)}" style="width:100%; height:150px; object-fit:cover; border-radius:6px; margin-bottom:8px;">`;

                    document.getElementById('previewProductBody').innerHTML = `
                        ${mediaHtml}
                        <span class="product-category" style="color:var(--accent); font-size:10px;">${DFUtil.escapeHtml(p.category)}</span>
                        <h3 style="color:#fff; margin:4px 0; font-size:16px;">${DFUtil.escapeHtml(p.name)}</h3>
                        <div style="color:var(--accent); font-size:18px; font-weight:bold; margin-bottom:8px;">${DFUtil.formatPrice(p.price)}</div>
                        <p style="color:var(--text-2); font-size:12px; line-height:1.5;">${DFUtil.escapeHtml(p.description || '')}</p>
                    `;
                    document.getElementById('previewProductModal').classList.add('open');
                }
            }));

            container.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
                const p = products.find(x => x.id === Number(btn.dataset.edit));
                if (!p) return;
                productForm.id.value = p.id;
                productForm.name.value = p.name;
                productForm.category.value = p.category;
                productForm.price.value = p.price;
                productForm.oldPrice.value = p.old_price || '';
                productForm.description.value = p.description || '';
                const sizesInput = document.getElementById('productSizes');
                if (sizesInput) sizesInput.value = (p.sizes || []).join(', ');
                const isNewInput = document.getElementById('productIsNew');
                if (isNewInput) isNewInput.checked = !!p.is_new;

                currentMedia = p.media ? JSON.parse(JSON.stringify(p.media)) : (p.image ? [{ type: 'image', url: p.image }] : []);
                currentVariants = p.variants ? JSON.parse(JSON.stringify(p.variants)) : [];
                renderMediaPreview(); renderVariants();
                productModal.classList.add('open');
            }));

            container.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', () => {
                showConfirmModal('Удалить товар?', async () => {
                    await api('/api/products/' + btn.dataset.delete, { method: 'DELETE' });
                    await loadData();
                });
            }));

            container.querySelectorAll('[data-link-product]').forEach(btn => btn.addEventListener('click', () => {
                selectedProductForLink = products.find(x => x.id === Number(btn.dataset.linkProduct));
                linkInput.value = selectedProductForLink.link || '';
                linkModal.classList.add('open');
            }));
        }

        document.getElementById('addProductBtn')?.addEventListener('click', () => {
            productForm.reset(); productForm.id.value = '';
            const sizesInput = document.getElementById('productSizes');
            if (sizesInput) sizesInput.value = '';
            const isNewInput = document.getElementById('productIsNew');
            if (isNewInput) isNewInput.checked = false;
            currentMedia = []; currentVariants = [];
            renderMediaPreview(); renderVariants();
            productModal.classList.add('open');
        });

        productForm?.addEventListener('submit', async e => {
            e.preventDefault();

            const fd = new FormData(productForm);
            const cleanVariants = currentVariants.filter(v => v.name.trim() !== '');

            const data = {
                id: fd.get('id') ? Number(fd.get('id')) : null,
                name: fd.get('name').trim(),
                category: fd.get('category').trim(),
                price: Number(String(fd.get('price')).replace(/\D/g, '')),
                oldPrice: fd.get('oldPrice') ? Number(String(fd.get('oldPrice')).replace(/\D/g, '')) : null,
                description: fd.get('description').trim(),
                sizes: fd.get('sizes') ? fd.get('sizes').split(',').map(s => s.trim()).filter(Boolean) : [],
                media: currentMedia,
                variants: cleanVariants,
                hidden: false,
                is_new: !!fd.get('is_new')
            };

            if (currentMedia.length > 0) {
                const firstImg = currentMedia.find(m => m.type === 'image');
                if (firstImg) data.image = firstImg.url;
            }

            const existing = products.find(p => p.id === data.id);
            if (existing) {
                data.hidden = existing.hidden;
                data.link = existing.link;
            }

            try {
                const res = await api('/api/products', { method: 'POST', body: JSON.stringify(data) });

                if (res.success) {
                    DFUtil.toast('Товар сохранен', 'success');
                    await loadData();
                    productModal.classList.remove('open');
                } else {
                    DFUtil.toast(res.error || 'Ошибка сохранения', 'error');
                }
            } catch (err) {
                console.error('Ошибка отправки:', err);
                DFUtil.toast('Ошибка сети при сохранении', 'error');
            }
        });

        const titles = {
            products: 'Товары', orders: 'Заказы', promo: 'Промокоды',
            users: 'Пользователи', pickup: 'Точки выдачи', comments: 'Комментарии',
            pages: 'Страницы', settings: 'Настройки'
        };
        navItems.forEach(item => item.addEventListener('click', () => {
            const key = item.dataset.section;
            navItems.forEach(n => n.classList.toggle('active', n === item));
            sections.forEach(s => s.classList.toggle('active', s.dataset.section === key));
            if (pageTitle) pageTitle.textContent = titles[key] || key;
        }));

        document.getElementById('logoutBtn')?.addEventListener('click', () => {
            Auth.logout();
            window.location.href = 'login.html';
        });

        function statusLabel(s) {
            return ({ active: 'Оформлен', shipped: 'В доставке', delivering: 'Доставляется',
                arrived: 'Приехал', done: 'Завершён', canceled: 'Отменён', deleted: 'Удалён' })[s] || s;
        }
        function payLabel(s) {
            return ({ pending: 'Ожидает', paid: 'Оплачен', canceled: 'Отменён' })[s] || s;
        }

        function renderOrders() {
            const box = document.getElementById('adminOrdersList');
            if (!box) return;
            let list = orders.slice();
            if (orderFilter === 'deleted') list = list.filter(o => o.deleted_at);
            else { list = list.filter(o => !o.deleted_at); if (orderFilter !== 'all') list = list.filter(o => o.status === orderFilter); }

            if (!list.length) { box.innerHTML = '<div class="list-empty">Заказов нет</div>'; return; }

            box.innerHTML = list.map(o => `
                <div class="list-item" data-order-id="${o.id}">
                    <div class="list-item-info">
                        <h4>Заказ №${o.id} · ${DFUtil.formatPrice(o.total)}</h4>
                        <p>${DFUtil.formatDate(o.createdAt || o.created_at)} · ${DFUtil.escapeHtml(o.name || '')} · ${DFUtil.escapeHtml(o.phone || '')}</p>
                        <p><b>${payLabel(o.payment_status)}</b> · ${statusLabel(o.status)}</p>
                    </div>
                    <div class="list-actions">
                        <button class="btn-ghost" data-order-view="${o.id}" style="font-size:12px; padding:4px 8px;">Открыть</button>
                    </div>
                </div>
            `).join('');

            box.querySelectorAll('[data-order-view]').forEach(b => b.addEventListener('click', () => openOrderModal(+b.dataset.orderView)));

            document.querySelectorAll('[data-order-filter]').forEach(b => {
                b.classList.toggle('active', b.dataset.orderFilter === orderFilter);
                b.onclick = () => { orderFilter = b.dataset.orderFilter; renderOrders(); };
            });
        }

        function openOrderModal(id) {
            const o = orders.find(x => x.id === id);
            if (!o) return;
            const body = document.getElementById('orderModalBody');
            const items = (o.items || []).map(i => `<li>${DFUtil.escapeHtml(i.name)} × ${i.quantity} — ${DFUtil.formatPrice(i.price * i.quantity)}</li>`).join('');
            body.innerHTML = `
                <p style="font-size:13px; color:var(--text-2); margin-bottom:8px;">
                    ${DFUtil.formatDate(o.createdAt || o.created_at)}<br>
                    ${DFUtil.escapeHtml(o.name || '')} · ${DFUtil.escapeHtml(o.phone || '')} · ${DFUtil.escapeHtml(o.email || '')}<br>
                    ${DFUtil.escapeHtml(o.address || '')}
                </p>
                <ul style="font-size:13px; margin:8px 0 12px 18px;">${items}</ul>
                <div class="form-row"><label style="font-size:12px;">Статус</label>
                    <select class="input select" id="orderStatusSelect">
                        ${['active','shipped','delivering','arrived','done','canceled'].map(s =>
                            `<option value="${s}" ${o.status === s ? 'selected' : ''}>${statusLabel(s)}</option>`).join('')}
                    </select>
                </div>
                <div style="display:flex; gap:4px; margin-top:8px;">
                    <button class="btn-accent" id="orderSaveBtn" style="flex:1; padding:6px;">Сохранить статус</button>
                    ${o.deleted_at
                        ? `<button class="btn-ghost" id="orderRestoreBtn" style="padding:6px;">Восстановить</button>`
                        : `<button class="btn-ghost" id="orderDeleteBtn" style="padding:6px; color:var(--danger);">Удалить</button>`}
                </div>
            `;
            document.getElementById('orderSaveBtn').onclick = async () => {
                const status = document.getElementById('orderStatusSelect').value;
                await api('/api/order/status', { method: 'POST', body: JSON.stringify({ id: o.id, status }) });
                await loadData();
                document.getElementById('orderModal').classList.remove('open');
            };
            document.getElementById('orderDeleteBtn')?.addEventListener('click', () => {
                showConfirmModal('Удалить заказ?', async () => {
                    await api('/api/orders/' + o.id, { method: 'DELETE' });
                    await loadData();
                    document.getElementById('orderModal').classList.remove('open');
                });
            });
            document.getElementById('orderRestoreBtn')?.addEventListener('click', async () => {
                await api('/api/orders/' + o.id, { method: 'PATCH', body: JSON.stringify({ deleted_at: null }) });
                await loadData();
                document.getElementById('orderModal').classList.remove('open');
            });
            document.getElementById('orderModal').classList.add('open');
        }

        function renderPromos() {
            const box = document.getElementById('adminPromoList');
            if (!box) return;
            if (!promos.length) { box.innerHTML = '<div class="list-empty">Промокодов нет</div>'; return; }
            box.innerHTML = promos.map(p => `
                <div class="list-item">
                    <div class="list-item-info">
                        <h4>${DFUtil.escapeHtml(p.code)}</h4>
                        <p>${p.type === 'percent' ? p.value + '%' : DFUtil.formatPrice(p.value)} · использован: ${p.usedCount || 0}</p>
                    </div>
                    <div class="list-actions">
                        <button class="btn-icon-admin danger" data-del-promo="${p.id}" title="Удалить"><img src="images/delete.png"></button>
                    </div>
                </div>
            `).join('');
            box.querySelectorAll('[data-del-promo]').forEach(b => b.addEventListener('click', () => {
                showConfirmModal('Удалить промокод?', async () => {
                    await api('/api/promos/' + b.dataset.delPromo, { method: 'DELETE' });
                    await loadData();
                });
            }));
        }

        document.getElementById('promoForm')?.addEventListener('submit', async e => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await api('/api/promos', { method: 'POST', body: JSON.stringify({
                code: fd.get('code').trim().toUpperCase(),
                type: fd.get('type'),
                value: Number(fd.get('value'))
            }) });
            e.target.reset();
            document.getElementById('promoModal').classList.remove('open');
            await loadData();
        });

        function renderUsers() {
            const box = document.getElementById('adminUsersList');
            if (!box) return;
            if (!users.length) { box.innerHTML = '<div class="list-empty">Пользователей нет</div>'; return; }
            box.innerHTML = users.map(u => `
                <div class="list-item">
                    <div class="list-item-info">
                        <h4>${DFUtil.escapeHtml(u.name || u.login)} ${u.role === 'admin' ? '· <span style="color:var(--accent);">admin</span>' : ''}</h4>
                        <p>${DFUtil.escapeHtml(u.login || '')} · ${DFUtil.escapeHtml(u.email || '')} · ${DFUtil.escapeHtml(u.phone || '')}</p>
                    </div>
                </div>
            `).join('');
        }

        function loadPickup() {
            const box = document.getElementById('pickupList');
            const count = document.getElementById('pickupCount');
            if (!box) return;
            fetch('/api/pickup').then(r => r.json()).then(data => {
                const points = Array.isArray(data) ? data : (data.points || []);
                if (count) count.textContent = `(${points.length})`;
                if (!points.length) { box.innerHTML = '<div class="list-empty">Точек нет</div>'; return; }
                box.innerHTML = points.map(p => `
                    <div class="list-item">
                        <div class="list-item-info">
                            <h4>${DFUtil.escapeHtml(p.city)}, ${DFUtil.escapeHtml(p.address)}</h4>
                            <p>${DFUtil.escapeHtml(p.name || 'ПВЗ')} ${p.lat ? '· ' + p.lat + ', ' + p.lng : ''}</p>
                        </div>
                        <div class="list-actions">
                            <button class="btn-icon-admin danger" data-del-pickup="${p.id}" title="Удалить"><img src="images/delete.png"></button>
                        </div>
                    </div>
                `).join('');
                box.querySelectorAll('[data-del-pickup]').forEach(b => b.addEventListener('click', () => {
                    showConfirmModal('Удалить точку?', async () => {
                        await api('/api/pickup/' + b.dataset.delPickup, { method: 'DELETE' });
                        loadPickup();
                    });
                }));
            });
        }

        document.getElementById('pickupAccordionBtn')?.addEventListener('click', () => {
            const content = document.getElementById('pickupAccordionContent');
            if (content) content.style.display = content.style.display === 'none' ? 'block' : 'none';
        });

        document.getElementById('pickupForm')?.addEventListener('submit', async e => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await api('/api/pickup', { method: 'POST', body: JSON.stringify({
                city: fd.get('city').trim(),
                name: fd.get('name').trim(),
                address: fd.get('address').trim(),
                lat: fd.get('lat') ? Number(fd.get('lat')) : null,
                lng: fd.get('lng') ? Number(fd.get('lng')) : null
            }) });
            e.target.reset();
            loadPickup();
        });

        document.getElementById('pickupBulkBtn')?.addEventListener('click', async () => {
            const text = document.getElementById('pickupBulkText').value.trim();
            if (!text) return;

            const btn = document.getElementById('pickupBulkBtn');
            const originalText = btn.textContent;
            btn.textContent = 'Загрузка...';
            btn.disabled = true;

            try {
                const res = await api('/api/pickup/bulk', {
                    method: 'POST',
                    body: JSON.stringify({ text: text })
                });

                if (res.success) {
                    DFUtil.toast(`Успешно добавлено точек: ${res.total}`, 'success');
                    document.getElementById('pickupBulkText').value = '';
                    loadPickup();
                } else {
                    DFUtil.toast(res.error || 'Ошибка загрузки', 'error');
                }
            } catch (e) {
                DFUtil.toast('Ошибка сети', 'error');
            } finally {
                btn.textContent = originalText;
                btn.disabled = false;
            }
        });

        function renderPendingComments() {
            const box = document.getElementById('pendingCommentsList');
            if (!box) return;
            if (!pendingComments.length) { box.innerHTML = '<div class="list-empty">Новых отзывов нет</div>'; return; }
            box.innerHTML = pendingComments.map(c => `
                <div class="list-item">
                    <div class="list-item-info">
                        <h4>${DFUtil.escapeHtml(c.userName || c.login || 'Аноним')} · ${DFUtil.stars(c.rating || 5)}</h4>
                        <p>${DFUtil.escapeHtml(c.text)}</p>
                    </div>
                    <div class="list-actions">
                        <button class="btn-ghost" data-approve-comment="${c.id}" style="font-size:12px; padding:4px 8px;">Одобрить</button>
                        <button class="btn-icon-admin danger" data-reject-comment="${c.id}" title="Отклонить"><img src="images/delete.png"></button>
                    </div>
                </div>
            `).join('');
            box.querySelectorAll('[data-approve-comment]').forEach(b => b.addEventListener('click', async () => {
                await api('/api/comments/moderate', { method: 'POST', body: JSON.stringify({ id: Number(b.dataset.approveComment), action: 'approve' }) });
                await loadData();
            }));
            box.querySelectorAll('[data-reject-comment]').forEach(b => b.addEventListener('click', async () => {
                await api('/api/comments/moderate', { method: 'POST', body: JSON.stringify({ id: Number(b.dataset.rejectComment), action: 'reject' }) });
                await loadData();
            }));
        }

        function loadPageEditor() {
            const editor = document.getElementById('liveEditorContent');
            if (!editor) return;
            const pages = Store.getPages();
            editor.value = pages[currentPageKey] || '';
            document.querySelectorAll('[data-page-editor]').forEach(b => {
                b.classList.toggle('active', b.dataset.pageEditor === currentPageKey);
                b.onclick = () => {
                    currentPageKey = b.dataset.pageEditor;
                    editor.value = Store.getPages()[currentPageKey] || '';
                    document.querySelectorAll('[data-page-editor]').forEach(x => x.classList.toggle('active', x === b));
                };
            });
            document.getElementById('savePagesBtn').onclick = async () => {
                await Store.savePage(currentPageKey, editor.value);
                await Store.refreshServerData();
                DFUtil.toast('Страница сохранена', 'success');
            };
            document.getElementById('addLinkBtn').onclick = () => {
                const url = prompt('Введите URL:');
                if (!url) return;
                const ta = editor;
                const start = ta.selectionStart, end = ta.selectionEnd;
                const text = ta.value.slice(start, end) || url;
                ta.setRangeText(`<a href="${url}" target="_blank">${text}</a>`, start, end, 'end');
            };
        }

        function loadSettings() {
            const s = Store.getSettings();
            const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
            set('setLegalName', s.legalName);
            set('setInn', s.inn);
            set('setEmail', s.email);
            set('setPhone', s.phone);
            set('setAddress', s.address);
            set('setVk', s.vk || s.tg || '');
        }

        document.getElementById('saveSettingsBtn')?.addEventListener('click', async () => {
            const payload = {
                legalName: document.getElementById('setLegalName').value.trim(),
                inn: document.getElementById('setInn').value.trim(),
                email: document.getElementById('setEmail').value.trim(),
                phone: document.getElementById('setPhone').value.trim(),
                address: document.getElementById('setAddress').value.trim(),
                vk: document.getElementById('setVk').value.trim()
            };
            await Store.saveSettings(Object.assign({}, Store.getSettings(), payload));
            DFUtil.toast('Настройки сохранены', 'success');
            await loadData();
        });

        function loadBanner() {
            const s = Store.getSettings();
            const nameEl = document.getElementById('bannerImageName');
            const delBtn = document.querySelector('[data-delete-img="bannerImage"]');
            if (s.bannerImage) {
                if (nameEl) nameEl.textContent = 'Баннер загружен';
                if (delBtn) delBtn.style.display = 'inline-flex';
            } else {
                if (nameEl) nameEl.textContent = '';
                if (delBtn) delBtn.style.display = 'none';
            }
        }

        document.getElementById('bannerImage')?.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const data = await uploadFile(file);
            if (data.success) {
                await Store.saveSettings(Object.assign({}, Store.getSettings(), { bannerImage: data.url }));
                await Store.refreshServerData();
                loadBanner();
                DFUtil.toast('Баннер обновлён', 'success');
            }
        });

        document.querySelector('[data-delete-img="bannerImage"]')?.addEventListener('click', async () => {
            await Store.saveSettings(Object.assign({}, Store.getSettings(), { bannerImage: '' }));
            await Store.refreshServerData();
            loadBanner();
            DFUtil.toast('Баннер удалён');
        });

        document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => {
            document.getElementById(b.dataset.close)?.classList.remove('open');
        }));
        document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => {
            if (e.target === m) m.classList.remove('open');
        }));

        goToLinkBtn?.addEventListener('click', async () => {
            const url = linkInput.value.trim();
            if (!selectedProductForLink) return;

            if (selectedProductForLink.link !== url) {
                await api('/api/products', { method: 'POST', body: JSON.stringify({ ...selectedProductForLink, link: url, oldPrice: selectedProductForLink.old_price, is_new: !!selectedProductForLink.is_new }) });
                await loadData();
            }

            if (url) window.open(url, '_blank');
            linkModal.classList.remove('open');
        });

        deleteLinkBtn?.addEventListener('click', async () => {
            if (!selectedProductForLink) return;
            linkInput.value = '';
            await api('/api/products', { method: 'POST', body: JSON.stringify({ ...selectedProductForLink, link: '', oldPrice: selectedProductForLink.old_price, is_new: !!selectedProductForLink.is_new }) });
            await loadData();
            linkModal.classList.remove('open');
        });

        adminProductSearch?.addEventListener('input', renderProducts);

        document.querySelector('[data-open-modal="promoModal"]')?.addEventListener('click', () => {
            document.getElementById('promoModal').classList.add('open');
        });

        await loadData();
    }
});