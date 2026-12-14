// server.js — DropFlow
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('./database');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const axios = require('axios');
const bcrypt = require('bcrypt');
const multer = require('multer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SESSION_SECRET) {
    console.warn('⚠️ SESSION_SECRET не задан в .env');
}

app.use(helmet({ contentSecurityPolicy: false }));

const generalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300 });
app.use('/api/', generalLimiter);
const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 10 });
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 10 });

app.use(express.json({ limit: '2mb' }));

const PUBLIC_DIR = path.join(__dirname, 'public');
if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });

app.use((req, res, next) => {
    const p = req.path.toLowerCase();
    const blocked = ['/\\.env', '/server.js', '/database.js', '/shop.db', '/package.json', '/package-lock.json', '/readme.md'];
    if (blocked.some(b => p === b || p.startsWith(b)) || p.startsWith('/.git')) {
        return res.status(403).send('Forbidden');
    }
    next();
});

app.use(express.static(PUBLIC_DIR));

const SECRET = process.env.SESSION_SECRET || 'dropflow-change-me';
const TOKEN_TTL = 30 * 24 * 60 * 60 * 1000;

function signToken(login) {
    const issuedAt = Date.now();
    const payload = `${login}.${issuedAt}`;
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
    return `${payload}.${sig}`;
}
function parseToken(token) {
    if (!token) return null;
    const parts = String(token).split('.');
    if (parts.length !== 3) return null;
    const [login, issuedAt, sig] = parts;
    const expect = crypto.createHmac('sha256', SECRET).update(`${login}.${issuedAt}`).digest();
    let given;
    try { given = Buffer.from(sig, 'hex'); } catch (e) { return null; }
    if (given.length !== expect.length || !crypto.timingSafeEqual(given, expect)) return null;
    const ts = Number(issuedAt);
    if (!ts || Date.now() - ts > TOKEN_TTL) return null;
    return login;
}
function authHeader(req) {
    const h = req.headers['authorization'] || '';
    return h.startsWith('Bearer ') ? h.slice(7) : req.headers['x-token'];
}
async function getUser(req) {
    const login = parseToken(authHeader(req));
    if (!login) return null;
    const r = await db.query('SELECT * FROM users WHERE login = $1', [login]);
    return r.rows[0] || null;
}
async function requireAdmin(req, res, next) {
    const user = await getUser(req);
    if (!user || user.role !== 'admin') return res.status(403).json({ error: 'Доступ только для администратора' });
    req.user = user;
    next();
}
async function requireUser(req, res, next) {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Требуется вход' });
    req.user = user;
    next();
}

const imagesDir = path.join(__dirname, 'public', 'images');
if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, imagesDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, Date.now() + '-' + crypto.randomBytes(4).toString('hex') + ext);
    }
});

// Разрешены изображения и видео
const upload = multer({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 }, // Увеличили до 15МБ для видео
    fileFilter: (req, file, cb) => {
        const okType = /^(image\/(jpe?g|png|webp)|video\/(mp4|webm|quicktime))$/i.test(file.mimetype || '');
        const okExt = /\.(jpe?g|png|webp|mp4|webm|mov)$/i.test(file.originalname || '');
        if (okType && okExt) return cb(null, true);
        cb(new Error('Разрешены изображения и видео (MP4, WebM)'));
    }
});

async function tgNotify(text) {
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const tgChatId = process.env.TELEGRAM_CHAT_ID;
    if (!tgToken || !tgChatId) return;
    try {
        await axios.post(`https://api.telegram.org/bot${tgToken}/sendMessage`, { chat_id: tgChatId, text, parse_mode: 'Markdown' });
    } catch (e) { console.error('❌ Ошибка Telegram:', e.message); }
}

// ================= АВТОРИЗАЦИЯ =================
app.post('/api/auth/register', [
    body('login').trim().isLength({ min: 3 }),
    body('password').isLength({ min: 6 }),
    body('name').trim().isLength({ min: 5 }),
    body('email').trim().isEmail(),
    body('phone').trim().isLength({ min: 10 })
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, error: errors.array()[0].msg });
    try {
        const { login, password, name, email, phone } = req.body;
        const exists = await db.query('SELECT id FROM users WHERE login = $1 OR email = $2', [login.toLowerCase(), email.toLowerCase()]);
        if (exists.rows.length) return res.status(400).json({ success: false, error: 'Логин или email уже заняты' });
        const hash = await bcrypt.hash(password, 10);
        await db.query('INSERT INTO users (login, password_hash, name, email, phone, role) VALUES ($1,$2,$3,$4,$5,$6)',
            [login.toLowerCase(), hash, name, email.toLowerCase(), phone, 'user']);
        res.json({ success: true, token: signToken(login.toLowerCase()), user: { login: login.toLowerCase(), name, email, phone, role: 'user' } });
    } catch (err) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { login, password } = req.body;
        const key = String(login || '').trim().toLowerCase();
        const r = await db.query('SELECT * FROM users WHERE login = $1 OR email = $1', [key]);
        const user = r.rows[0];
        if (!user) return res.status(401).json({ success: false, error: 'Пользователь не найден' });
        const ok = await bcrypt.compare(String(password || ''), user.password_hash);
        if (!ok) return res.status(401).json({ success: false, error: 'Неверный пароль' });
        res.json({ success: true, token: signToken(user.login), user: { login: user.login, name: user.name, email: user.email, phone: user.phone, role: user.role } });
    } catch (err) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

app.get('/api/auth/me', async (req, res) => {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ success: false });
    res.json({ success: true, user: { login: user.login, name: user.name, email: user.email, phone: user.phone, role: user.role } });
});

app.post('/api/auth/change-password', requireUser, async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        const ok = await bcrypt.compare(String(oldPassword || ''), req.user.password_hash);
        if (!ok) return res.status(400).json({ success: false, error: 'Текущий пароль неверен' });
        const hash = await bcrypt.hash(newPassword, 10);
        await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

app.post('/api/profile', requireUser, async (req, res) => {
    try {
        const { name, email, phone } = req.body;
        const dup = await db.query('SELECT id FROM users WHERE email = $1 AND id <> $2', [email.toLowerCase(), req.user.id]);
        if (dup.rows.length) return res.status(400).json({ success: false, error: 'Этот email уже занят' });
        await db.query('UPDATE users SET name = $1, email = $2, phone = $3 WHERE id = $4', [name, email.toLowerCase(), phone, req.user.id]);
        res.json({ success: true, user: { login: req.user.login, name, email: email.toLowerCase(), phone, role: req.user.role } });
    } catch (err) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

// ================= ТОВАРЫ =================
app.get('/api/products', async (req, res) => {
    try {
        // Получаем товары вместе со средним рейтингом и количеством одобренных отзывов
        const query = `
            SELECT 
                p.*,
                COALESCE(ROUND(AVG(c.rating)::numeric, 1), 5.0) AS avg_rating,
                COUNT(c.id) AS reviews_count
            FROM products p
            LEFT JOIN comments c ON c.product_id = p.id AND c.approved = true
            GROUP BY p.id
            ORDER BY p.id DESC
        `;
        const result = await db.query(query);
        
        const rows = result.rows.map(r => ({
            ...r,
            variants: typeof r.variants === 'string' ? JSON.parse(r.variants) : (r.variants || []),
            // Приводим типы, чтобы фронтенд не запутался
            avg_rating: Number(r.avg_rating) || 5,
            reviews_count: Number(r.reviews_count) || 0
        }));
        res.json(rows);
    } catch (err) { 
        console.error('Ошибка загрузки товаров:', err);
        res.status(500).json({ error: err.message }); 
    }
});

app.post('/api/products', requireAdmin, async (req, res) => {
    const { id, name, category, oldPrice, popular, image, description, hidden, variants, sizes, link, media } = req.body;
    const price = Math.max(1, Math.round(Number(req.body.price) || 0));
    if (!price) return res.status(400).json({ success: false, error: 'Укажите корректную цену' });
    const rating = Math.min(5, Math.max(0, Number(req.body.rating) || 5));
    const safeOldPrice = oldPrice === null || oldPrice === undefined || oldPrice === '' ? null : Math.max(0, Math.round(Number(oldPrice) || 0));
    const variantsJson = variants ? JSON.stringify(variants) : '[]';
    const sizesJson = sizes ? JSON.stringify(sizes) : '[]';
    const mediaJson = media ? JSON.stringify(media) : '[]';
    
    try {
        if (id) {
            await db.query(`UPDATE products SET name=$1, category=$2, price=$3, old_price=$4, rating=$5, popular=$6, image=$7, description=$8, hidden=$9, variants=$10, sizes=$11, link=$12, media=$13 WHERE id=$14`,
                [name, category, price, safeOldPrice, rating, popular, image, description, hidden, variantsJson, sizesJson, link, mediaJson, id]);
        } else {
            await db.query(`INSERT INTO products (name, category, price, old_price, rating, popular, image, description, hidden, variants, sizes, link, media)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
                [name, category, price, safeOldPrice, rating, popular, image, description, hidden, variantsJson, sizesJson, link, mediaJson]);
        }
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Счетчик просмотров
app.post('/api/products/:id/view', async (req, res) => {
    try {
        await db.query('UPDATE products SET views = views + 1 WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});
// Похожие товары (на основе совместных покупок)
app.get('/api/products/:id/similar', async (req, res) => {
    try {
        const productId = req.params.id;

        // 1. Находим все заказы, в которых есть этот товар
        const ordersRes = await db.query(
            `SELECT items FROM orders WHERE items @> $1::jsonb`,
            [JSON.stringify([{ id: Number(productId) }])]
        );

        // 2. Собираем ID других товаров из этих заказов
        const counts = {};
        ordersRes.rows.forEach(row => {
            let items = [];
            try { items = typeof row.items === 'string' ? JSON.parse(row.items) : row.items; } catch(e) {}
            items.forEach(item => {
                const id = Number(item.id);
                if (id && id !== Number(productId)) {
                    counts[id] = (counts[id] || 0) + 1;
                }
            });
        });

        // 3. Сортируем по частоте и берем топ-4
        const similarIds = Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([id]) => Number(id));

        if (!similarIds.length) {
            // Если совместных покупок нет — возвращаем товары из той же категории
            const pRes = await db.query('SELECT category FROM products WHERE id = $1', [productId]);
            const cat = pRes.rows[0]?.category;
            if (!cat) return res.json([]);
            const fallback = await db.query(
                `SELECT * FROM products WHERE category = $1 AND id <> $2 AND hidden = false LIMIT 4`,
                [cat, productId]
            );
            return res.json(fallback.rows.map(r => ({
                ...r,
                variants: typeof r.variants === 'string' ? JSON.parse(r.variants) : (r.variants || [])
            })));
        }

        // 4. Достаем полные данные найденных товаров
        const result = await db.query(
            `SELECT * FROM products WHERE id = ANY($1::int[]) AND hidden = false`,
            [similarIds]
        );

        // Сохраняем порядок (по частоте покупок)
        const map = {};
        result.rows.forEach(r => map[r.id] = r);
        const ordered = similarIds.map(id => map[id]).filter(Boolean);

        res.json(ordered.map(r => ({
            ...r,
            variants: typeof r.variants === 'string' ? JSON.parse(r.variants) : (r.variants || [])
        })));
    } catch (err) {
        console.error('Ошибка рекомендаций:', err);
        res.status(500).json({ error: err.message });
    }
});
app.delete('/api/products/:id', requireAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM products WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= КАТЕГОРИИ =================
app.get('/api/categories', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM categories ORDER BY name');
        res.json(result.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/categories', requireAdmin, async (req, res) => {
    try {
        await db.query('INSERT INTO categories (name) VALUES ($1) ON CONFLICT DO NOTHING', [String(req.body.name).trim()]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/categories/:id', requireAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM categories WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= ЗАГРУЗКА ФАЙЛОВ =================
app.post('/api/upload', requireAdmin, upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ success: false, error: 'Файл не получен' });
    res.json({ success: true, url: '/images/' + req.file.filename });
});

// ================= ПРОМОКОДЫ =================
app.get('/api/promos', requireAdmin, async (req, res) => {
    try { res.json((await db.query('SELECT * FROM promos ORDER BY id')).rows); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/promo/check', async (req, res) => {
    try {
        const { code, subtotal } = req.body;
        const r = await db.query('SELECT * FROM promos WHERE UPPER(code) = UPPER($1)', [String(code || '').trim()]);
        const promo = r.rows[0];
        if (!promo) return res.json({ success: false, error: 'Промокод не найден' });
        let discount = promo.type === 'percent' ? Math.round(subtotal * promo.value / 100) : Math.min(promo.value, subtotal);
        res.json({ success: true, promo: { code: promo.code, type: promo.type, value: promo.value }, discount });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/promos', requireAdmin, async (req, res) => {
    try {
        const { code, type, value } = req.body;
        if (!['percent', 'fixed'].includes(type)) return res.status(400).json({ success: false, error: 'Неверный тип скидки' });
        const v = Math.max(0, Math.round(Number(value) || 0));
        await db.query('INSERT INTO promos (code, type, value) VALUES ($1,$2,$3) ON CONFLICT (code) DO UPDATE SET type=$2, value=$3', [String(code).toUpperCase().trim(), type, v]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/promos/:id', requireAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM promos WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= СТРАНИЦЫ, НАСТРОЙКИ =================
app.get('/api/pages', async (req, res) => {
    try {
        const r = await db.query('SELECT key, content FROM pages');
        const out = {};
        r.rows.forEach(row => out[row.key] = row.content);
        res.json(out);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/pages', requireAdmin, async (req, res) => {
    try {
        const { key, content } = req.body;
        await db.query(`INSERT INTO pages (key, content) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET content=$2`, [key, content]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/settings', async (req, res) => {
    try {
        const r = await db.query('SELECT key, value FROM settings');
        const out = {};
        r.rows.forEach(row => out[row.key] = row.value);
        res.json(out);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/settings', requireAdmin, async (req, res) => {
    try {
        const entries = Object.entries(req.body || {});
        for (const [key, value] of entries) {
            await db.query(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2`, [key, String(value ?? '')]);
        }
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= ЗАКАЗЫ =================
app.post('/api/order', orderLimiter, [
    body('name').trim().isLength({ min: 3 }),
    body('phone').trim().isLength({ min: 10 }),
    body('address').trim().isLength({ min: 5 }),
    body('items').isArray({ min: 1 })
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });
    try {
        const { name, phone, email, address, items, comment, promoCode } = req.body;
        const user = await getUser(req);
        let calculatedTotal = 0;
        const validItems = [];
        const MAX_QTY = 20;

        for (const item of items) {
            const p = await db.query('SELECT id, name, price, image FROM products WHERE id = $1 AND hidden = false', [item.id]);
            if (p.rows.length === 0) return res.status(400).json({ success: false, error: `Товар "${item.name}" больше не доступен` });
            const product = p.rows[0];
            const qty = Math.min(MAX_QTY, Math.max(1, Number(item.quantity) || 1));
            calculatedTotal += product.price * qty;
            validItems.push({ id: product.id, name: product.name, price: product.price, image: product.image, quantity: qty });
        }

        if (promoCode) {
            const r = await db.query('SELECT * FROM promos WHERE UPPER(code) = UPPER($1)', [promoCode.trim()]);
            const promo = r.rows[0];
            if (promo) {
                let discount = promo.type === 'percent' ? Math.round(calculatedTotal * promo.value / 100) : Math.min(promo.value, calculatedTotal);
                calculatedTotal = Math.max(0, calculatedTotal - discount);
            }
        }

        const result = await db.query(`INSERT INTO orders (name, phone, email, address, comment, items, total, status, payment_status, user_login)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
            [name, phone, email || (user ? user.email : null), address, comment || null, JSON.stringify(validItems), calculatedTotal, 'active', 'pending', user ? user.login : null]);
        const orderId = result.rows[0].id;
        await tgNotify(`🛒 *Новый заказ №${orderId}*\n\n👤 ${name}\n📞 ${phone}\n📍 ${address}\n💰 Сумма: ${calculatedTotal} ₽`);
        res.status(200).json({ success: true, orderId, total: calculatedTotal });
    } catch (err) {
        console.error('Ошибка сохранения заказа:', err);
        res.status(500).json({ success: false, error: 'Ошибка сервера' });
    }
});

app.get('/api/orders', requireAdmin, async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM orders ORDER BY id DESC');
        res.status(200).json(result.rows);
    } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

app.get('/api/orders/my', requireUser, async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM orders WHERE user_login = $1 ORDER BY id DESC', [req.user.login]);
        res.json(result.rows);
    } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

// Смена статуса с авто-уведомлением
app.post('/api/order/status', requireAdmin, async (req, res) => {
    try {
        const { id, status } = req.body;
        const allowed = ['active', 'shipped', 'delivering', 'arrived', 'done', 'canceled'];
        if (!allowed.includes(status)) return res.status(400).json({ success: false, error: 'Неверный статус' });
        
        await db.query('UPDATE orders SET status = $1 WHERE id = $2', [status, id]);
        
        if (status === 'shipped') await tgNotify(`📦 Заказ №${id} передан в доставку.`);
        if (status === 'done') await tgNotify(`✅ Заказ №${id} завершён.`);

        res.status(200).json({ success: true });
    } catch (err) { res.status(500).json({ success: false }); }
});

// УДАЛЕНИЕ ЗАКАЗА (В АРХИВ)
app.delete('/api/orders/:id', requireAdmin, async (req, res) => {
    try {
        await db.query('UPDATE orders SET deleted_at = NOW() WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ВОССТАНОВЛЕНИЕ ИЗ АРХИВА
app.patch('/api/orders/:id', requireAdmin, async (req, res) => {
    try {
        const { deleted_at } = req.body;
        if (deleted_at === null) await db.query('UPDATE orders SET deleted_at = NULL WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= ЮKASSA =================
app.post('/api/pay', orderLimiter, async (req, res) => {
    try {
        const { orderId } = req.body;
        const r = await db.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        const order = r.rows[0];
        if (!order) return res.status(404).json({ success: false, error: 'Заказ не найден' });
        if (order.payment_status === 'paid') return res.status(400).json({ success: false, error: 'Заказ уже оплачен' });

        const shopId = process.env.YOOKASSA_SHOP_ID;
        const secretKey = process.env.YOOKASSA_SECRET_KEY;
        if (!shopId || !secretKey) return res.status(500).json({ success: false, error: 'ЮKassa не настроена' });

        const host = process.env.SITE_URL || `${req.protocol}://${req.get('host')}`;
        const idempKey = crypto.randomUUID();
        let items = [];
        try { items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items; } catch(e) {}

        const receiptItems = items.map(item => ({
            description: item.name.substring(0, 128),
            quantity: String(item.quantity),
            amount: { value: Number(item.price).toFixed(2), currency: 'RUB' },
            vat_code: 1, payment_subject: 'commodity', payment_mode: 'full_payment'
        }));

        const payload = {
            amount: { value: Number(order.total).toFixed(2), currency: 'RUB' },
            capture: true,
            confirmation: { type: 'redirect', return_url: `${host}/payment.html?orderId=${order.id}` },
            description: `Заказ №${order.id} — DropFlow`,
            metadata: { order_id: String(order.id) },
            receipt: { customer: { email: order.email || 'guest@dropflow.ru', phone: order.phone }, items: receiptItems }
        };

        const resp = await axios.post('https://api.yookassa.ru/v3/payments', payload, {
            auth: { username: shopId, password: secretKey },
            headers: { 'Idempotence-Key': idempKey, 'Content-Type': 'application/json' }
        });
        const payment = resp.data;
        await db.query('UPDATE orders SET yookassa_payment_id = $1 WHERE id = $2', [payment.id, order.id]);
        res.json({ success: true, confirmation_url: payment.confirmation && payment.confirmation.confirmation_url });
    } catch (err) {
        console.error('Ошибка ЮKassa:', err.response ? err.response.data : err.message);
        res.status(500).json({ success: false, error: 'Ошибка создания платежа' });
    }
});

app.post('/api/yookassa/webhook', express.json({ type: '*/*' }), async (req, res) => {
    try {
        const event = req.body;
        if (!event || !event.object || !event.object.id) return res.status(400).send('Bad Request');
        if (event.event !== 'payment.succeeded' && event.event !== 'payment.canceled') return res.status(200).send('ok');

        const paymentId = event.object.id;
        const orderId = event.object.metadata && event.object.metadata.order_id;
        const shopId = process.env.YOOKASSA_SHOP_ID;
        const secretKey = process.env.YOOKASSA_SECRET_KEY;
        if (!shopId || !secretKey) return res.status(500).send('Config Error');

        const check = await axios.get(`https://api.yookassa.ru/v3/payments/${paymentId}`, { auth: { username: shopId, password: secretKey } });
        const realPayment = check.data;

        if (realPayment.status === 'succeeded' && orderId) {
            await db.query(`UPDATE orders SET payment_status='paid' WHERE id=$1 AND yookassa_payment_id=$2`, [orderId, paymentId]);
            await tgNotify(`✅ Заказ №${orderId} — оплата подтверждена ЮKassa`);
        } else if (realPayment.status === 'canceled' && orderId) {
            await db.query(`UPDATE orders SET payment_status='canceled' WHERE id=$1`, [orderId]);
        }
        res.status(200).send('ok');
    } catch (err) {
        console.error('Webhook error:', err.message);
        res.status(500).send('error');
    }
});

// Проверка статуса с защитой (только владелец)
app.get('/api/payment-status/:orderId', async (req, res) => {
    try {
        const orderId = req.params.orderId;
        const user = await getUser(req);
        
        const r = await db.query('SELECT id, total, status, payment_status, user_login FROM orders WHERE id = $1', [orderId]);
        const order = r.rows[0];
        if (!order) return res.status(404).json({ success: false });

        if (order.user_login && (!user || user.login !== order.user_login)) {
            return res.status(403).json({ success: false, error: 'Нет доступа' });
        }
        res.json({ success: true, order });
    } catch (err) { res.status(500).json({ success: false }); }
});

// ================= ТОЧКИ ВЫДАЧИ =================
app.get('/api/pickup', async (req, res) => {
    try {
        const r = await db.query('SELECT * FROM pickup_points ORDER BY city, name');
        res.json(r.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/pickup', requireAdmin, async (req, res) => {
    try {
        const { name, address, city, lat, lng } = req.body;
        await db.query('INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1,$2,$3,$4,$5)',
            [name, address, city, lat ? Number(lat) : null, lng ? Number(lng) : null]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/pickup/bulk', requireAdmin, async (req, res) => {
    try {
        let items = req.body.items || [];
        if (req.body.text) {
            items = req.body.text.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
                const parts = line.split(/[;,\t]/).map(s => s.trim());
                return { city: parts[0], name: parts[1], address: parts[2], lat: parts[3] || null, lng: parts[4] || null };
            });
        }
        for (const it of items) {
            if (!it.city || !it.address) continue;
            await db.query('INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1,$2,$3,$4,$5)',
                [it.name || 'Пункт выдачи СДЭК', it.address, it.city, it.lat ? Number(it.lat) : null, it.lng ? Number(it.lng) : null]);
        }
        const c = await db.query('SELECT COUNT(*) FROM pickup_points');
        res.json({ success: true, total: Number(c.rows[0].count) });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/pickup/:id', requireAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM pickup_points WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= КОММЕНТАРИИ =================
app.get('/api/comments', async (req, res) => {
    try {
        const productId = req.query.productId;
        let rows;
        if (productId) rows = (await db.query('SELECT id, product_id, user_name, text, rating, images, created_at FROM comments WHERE approved = true AND product_id = $1 ORDER BY id DESC', [productId])).rows;
        else rows = (await db.query('SELECT id, product_id, user_name, text, rating, images, created_at FROM comments WHERE approved = true ORDER BY id DESC LIMIT 100')).rows;
        res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Отзывы с фото
app.post('/api/comments', requireUser, [
    body('text').trim().isLength({ min: 3, max: 1000 }),
    body('rating').optional().isInt({ min: 1, max: 5 })
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, error: errors.array()[0].msg });
    try {
        const { productId, text, rating, images } = req.body;
        await db.query('INSERT INTO comments (product_id, user_login, user_name, text, rating, images, approved) VALUES ($1,$2,$3,$4,$5,$6,false)',
            [productId, req.user.login, req.user.name, text, rating || 5, JSON.stringify(images || [])]);
        res.json({ success: true, message: 'Комментарий отправлен на модерацию' });
    } catch (err) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

app.get('/api/comments/pending', requireAdmin, async (req, res) => {
    try {
        const r = await db.query(`SELECT c.*, p.name AS product_name FROM comments c LEFT JOIN products p ON p.id = c.product_id WHERE c.approved = false ORDER BY c.id DESC`);
        res.json(r.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/comments/moderate', requireAdmin, async (req, res) => {
    try {
        const { id, action } = req.body;
        if (action === 'approve') await db.query('UPDATE comments SET approved = true WHERE id = $1', [id]);
        else await db.query('DELETE FROM comments WHERE id = $1', [id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= ПОЛЬЗОВАТЕЛИ =================
app.get('/api/users', requireAdmin, async (req, res) => {
    try {
        const r = await db.query('SELECT login, name, email, phone, role, created_at FROM users ORDER BY id');
        res.json(r.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================= ОБРАБОТЧИК ОШИБОК =================
app.use((err, req, res, next) => {
    console.error('Ошибка запроса:', err.message);
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ success: false, error: 'Файл больше 15 МБ' });
    if (res.headersSent) return next(err);
    res.status(500).json({ success: false, error: 'Ошибка загрузки: ' + err.message });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Сервер запущен на http://localhost:${PORT}`);
    console.log('📂 Статика раздаётся из папки public/');
});