// data.js — DropFlow (фронтенд-хранилище)
const DF = {
    KEYS: {
        cart: 'df_cart',
        fav: 'df_fav',
        session: 'df_session',
        cookie: 'df_cookie_ok'
    }
};

const DF_DEFAULT_PAGES = {
    about: `
        <h2>О магазине DropFlow</h2>
        <p>DropFlow — это небольшой интернет-магазин отобранных вручную товаров для дома. Мы не заваливаем каталог тысячами позиций: вместо этого выбираем то, что действительно хотим видеть у себя дома — тёплое, уютное и практичное.</p>
        <p>Каждый товар проходит наш отбор: мы проверяем качество материалов, честные фотографии и адекватную цену. Если вещь не выдерживает проверку — она не попадает в каталог.</p>
        <p>Мы работаем по всей России: заказы отправляются через СДЭК — в пункты выдачи или курьером до двери. Оплата проходит через защищённый сервис ЮKassa, а следить за статусом заказа можно в личном кабинете.</p>
    `,
    delivery: `
        <h2>Доставка и оплата</h2>
        <h3>Доставка</h3>
        <p>Мы отправляем заказы службой СДЭК по всей России.</p>
        <p><b>Пункт выдачи (ПВЗ СДЭК)</b> — самый выгодный способ. После оформления заказа вы выбираете удобный пункт на карте, посылка приходит туда обычно в течение 2–7 дней в зависимости от города.</p>
        <p><b>Курьер до двери</b> — курьер СДЭК доставит заказ по указанному адресу.</p>
        <h3>Оплата</h3>
        <p>Оплата производится онлайн через ЮKassa: банковские карты, СБП и другие доступные способы. Платёж защищён по стандартам безопасности, а после оплаты вы получаете электронный чек на email.</p>
    `,
    faq: `
        <h2>Часто спрашивают</h2>
        <div class="faq-list">
            <div class="faq-item">
                <button class="faq-q">Как быстро отправляете заказ?</button>
                <div class="faq-a"><p>Обычно в течение 1–2 рабочих дней после подтверждения оплаты. Далее срок зависит от города: ПВЗ СДЭК — как правило, 2–7 дней.</p></div>
            </div>
            <div class="faq-item">
                <button class="faq-q">Можно ли вернуть товар?</button>
                <div class="faq-a"><p>Да. Товар надлежащего качества можно вернуть или обменять в течение 14 дней с момента получения.</p></div>
            </div>
            <div class="faq-item">
                <button class="faq-q">Оплата прошла, а статус не обновился. Что делать?</button>
                <div class="faq-a"><p>Подождите 1–2 минуты и обновите страницу статуса заказа — банк подтверждает платёж не мгновенно.</p></div>
            </div>
            <div class="faq-item">
                <button class="faq-q">Как выбрать пункт выдачи?</button>
                <div class="faq-a"><p>При оформлении заказа выберите «Пункт выдачи СДЭК» и найдите удобный адрес в списке.</p></div>
            </div>
        </div>
    `,
    offer: `
        <h2>Публичная оферта</h2>
        <p>Настоящий документ является публичной офертой (предложением) — далее «Оферта». Акцептом Оферты является оформление заказа на сайте.</p>
        <h3>1. Общие положения</h3>
        <p>1.1. Продавец — укажите наименование (ИП или самозанятый) и ИНН, актуальные данные приведены в разделе «Контакты».</p>
        <p>1.2. Оферта определяет условия дистанционной продажи товаров через сайт и заключается в соответствии со ст. 435, 437, 494 ГК РФ.</p>
        <h3>2. Товар и заказ</h3>
        <p>2.1. Информация о товарах (название, описание, цена, фото) размещается на сайте и является публичной офертой в отношении каждого товара.</p>
        <h3>3. Цена и оплата</h3>
        <p>3.1. Цены указаны в рублях и включают стоимость товара. Стоимость доставки не входит в цену товара и оплачивается отдельно в соответствии с тарифами СДЭК.</p>
        <p>3.2. Оплата производится онлайн через платёжный сервис ЮKassa.</p>
        <h3>4. Доставка</h3>
        <p>4.1. Доставка осуществляется силами транспортной компании СДЭК: в пункты выдачи или курьером до адреса Покупателя.</p>
        <h3>5. Возврат и обмен</h3>
        <p>5.1. Товар надлежащего качества может быть возвращён или обменён в течение 14 дней, не считая дня покупки.</p>
    `,
    privacy: `
        <h2>Политика конфиденциальности</h2>
        <h3>1. Общие положения</h3>
        <p>1.1. Настоящая Политика определяет порядок обработки персональных данных пользователей сайта в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных».</p>
        <h3>2. Какие данные мы собираем</h3>
        <p>2.1. При регистрации и оформлении заказа: фамилия, имя, отчество; логин; адрес электронной почты; номер телефона; адрес доставки или выбранный пункт выдачи.</p>
        <h3>3. Цели обработки</h3>
        <p>3.1. Оформление, обработка и доставка заказов.</p>
        <p>3.2. Связь с Покупателем: подтверждение заказа, уведомления о статусе.</p>
        <h3>4. Передача третьим лицам</h3>
        <p>4.1. Мы передаём данные только в объёме, необходимом для исполнения заказа: транспортной компании (СДЭК) и платёжному сервису (ЮKassa).</p>
    `,
    'personal-data': `
        <h2>Согласие на обработку персональных данных</h2>
        <p>Оформляя заказ и/или регистрируясь на сайте, я даю согласие владельцу сайта (оператору персональных данных) на обработку моих персональных данных: фамилии, имени, отчества, логина, адреса электронной почты, номера телефона, адреса доставки.</p>
        <p><b>Цели обработки:</b> оформление и исполнение заказа, доставка товара, обратная связь по заказу.</p>
        <p>Согласие действует до его отзыва.</p>
    `,
    contacts: `
        <h2>Контакты</h2>
        <p>Будем рады помочь — напишите или позвоните.</p>
    `
};

const DF_DEFAULT_SETTINGS = {
    siteName: 'DropFlow',
    tagline: 'ONLINE STORE',
    email: 'artemka.sivyakov2005@gmail.com',
    phone: '+7 (902) 054-34-51',
    address: 'г. Северодвинск, бульвар Строителей, 17',
    tg: '@mirozak',
    legalName: 'Самозанятый Сивяков Артемий Сергеевич',
    inn: '290223956586'
};

const Store = {
    _get(key, def) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : def;
        } catch (e) { return def; }
    },
    _set(key, val) {
        try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
    },
    _remove(key) { localStorage.removeItem(key); },

    _settings: null,
    _pages: null,

    init() {
        this.refreshServerData();
    },

    async refreshServerData() {
        try {
            const [settings, pages] = await Promise.all([
                fetch('/api/settings').then(r => r.ok ? r.json() : {}),
                fetch('/api/pages').then(r => r.ok ? r.json() : {})
            ]);
            this._settings = Object.assign({}, DF_DEFAULT_SETTINGS, settings || {});
            this._pages = Object.assign({}, DF_DEFAULT_PAGES, pages || {});
        } catch (e) {
            console.warn('Сервер недоступен, использую дефолтные настройки');
            this._settings = DF_DEFAULT_SETTINGS;
            this._pages = DF_DEFAULT_PAGES;
        }
    },

    getSettings() { return this._settings || DF_DEFAULT_SETTINGS; },

    async saveSettings(settings) {
        const res = await fetch('/api/settings', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, this.authHeaders()),
            body: JSON.stringify(settings)
        });
        const data = await res.json();
        if (data.success) await this.refreshServerData();
        return data;
    },

    getPages() { return this._pages || DF_DEFAULT_PAGES; },

    async savePage(key, content) {
        const res = await fetch('/api/pages', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, this.authHeaders()),
            body: JSON.stringify({ key, content })
        });
        const data = await res.json();
        if (data.success) await this.refreshServerData();
        return data;
    },

    getCart() { return this._get(DF.KEYS.cart, []); },
    setCart(c) { return this._set(DF.KEYS.cart, c); },

    getFav() { return this._get(DF.KEYS.fav, []); },
    setFav(f) { return this._set(DF.KEYS.fav, f); },

    getSession() { return this._get(DF.KEYS.session, null); },
    setSession(s) { return this._set(DF.KEYS.session, s); },
    clearSession() { this._remove(DF.KEYS.session); },

    authHeaders() {
        const s = this.getSession();
        return s && s.token ? { 'Authorization': 'Bearer ' + s.token } : {};
    },

    // Проверяем, принял ли текущий пользователь куки
    getCookieOk() {
        const session = this.getSession();
        if (!session) return false;
        return localStorage.getItem(DF.KEYS.cookie + '_' + session.login) === '1';
    },
    setCookieOk() {
        const session = this.getSession();
        if (session) {
            localStorage.setItem(DF.KEYS.cookie + '_' + session.login, '1');
        }
    }
};

const DFUtil = {
    formatPrice(n) { return Number(n || 0).toLocaleString('ru-RU') + ' ₽'; },
    formatDate(iso) {
        const d = new Date(iso);
        const pad = n => String(n).padStart(2, '0');
        return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    escapeHtml(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },
    stars(rating) {
        const r = Math.round(Number(rating) || 0);
        return '★'.repeat(r) + '☆'.repeat(5 - r);
    },
    toast(message, type = 'info', duration = 3000) {
        const box = document.getElementById('toastBox');
        if (!box) return;
        const el = document.createElement('div');
        el.className = 'toast ' + type;
        el.textContent = message;
        box.appendChild(el);
        setTimeout(() => {
            el.classList.add('hide');
            setTimeout(() => el.remove(), 350);
        }, duration);
    }
};

// ===== ОБНОВЛЕННЫЙ COOKIE-БАННЕР =====
(function initCookieBanner() {
    document.addEventListener('DOMContentLoaded', () => {
        const banner = document.getElementById('cookieBanner');
        const acceptBtn = document.getElementById('cookieAccept');
        const check = document.getElementById('cookieAgreeCheck');
        if (!banner || !acceptBtn || !check) return;

        // Сохраняем ссылку на баннер глобально, чтобы app.js мог его скрывать
        window.cookieBannerEl = banner;

        // Показываем только если есть сессия и куки еще не приняты
        if (Store.getSession() && !Store.getCookieOk()) {
            // Задержка, чтобы не мигало при загрузке
            setTimeout(() => banner.classList.add('show'), 1000);
        }

        check.addEventListener('change', () => {
            acceptBtn.disabled = !check.checked;
        });

        acceptBtn.addEventListener('click', () => {
            if (check.checked) {
                Store.setCookieOk();
                banner.classList.remove('show');
            }
        });
    });
})();

Store.init();