// database.js — DropFlow
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'admin',
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'dropflow',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined
});

async function initDB() {
    try {
        // ЗАКАЗЫ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS orders (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(50) NOT NULL,
                email VARCHAR(255),
                address TEXT NOT NULL,
                comment TEXT,
                items JSONB NOT NULL,
                total INTEGER NOT NULL,
                status VARCHAR(50) DEFAULT 'active',
                payment_status VARCHAR(50) DEFAULT 'pending',
                user_login VARCHAR(100),
                yookassa_payment_id VARCHAR(255),
                "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                deleted_at TIMESTAMP
            );
        `);
        await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP`);

        // ТОВАРЫ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS products (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                category VARCHAR(100) NOT NULL,
                price INTEGER NOT NULL,
                old_price INTEGER,
                rating REAL DEFAULT 5,
                popular BOOLEAN DEFAULT false,
                hidden BOOLEAN DEFAULT false,
                is_new BOOLEAN DEFAULT false,
                image TEXT,
                description TEXT,
                variants JSONB DEFAULT '[]',
                sizes JSONB DEFAULT '[]',
                media JSONB DEFAULT '[]',
                link TEXT,
                views INTEGER DEFAULT 0,
                reviews JSONB DEFAULT '[]'
            );
        `);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS variants JSONB DEFAULT '[]'`);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS sizes JSONB DEFAULT '[]'`);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS media JSONB DEFAULT '[]'`);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS link TEXT`);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS views INTEGER DEFAULT 0`);
        await pool.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS is_new BOOLEAN DEFAULT false`);

        // КАТЕГОРИИ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS categories (
                id SERIAL PRIMARY KEY,
                name VARCHAR(100) UNIQUE NOT NULL
            );
        `);

        // ПОЛЬЗОВАТЕЛИ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                login VARCHAR(100) UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE,
                phone VARCHAR(50),
                role VARCHAR(20) DEFAULT 'user',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        const adminCheck = await pool.query(`SELECT id FROM users WHERE login = 'admin'`);
        if (adminCheck.rows.length === 0) {
            const bcrypt = require('bcrypt');
            const hash = await bcrypt.hash('admin123', 10);
            await pool.query(
                `INSERT INTO users (login, password_hash, name, email, phone, role) VALUES ('admin',$1,'Администратор','admin@dropflow.ru','+7 (999) 000-00-00','admin')`,
                [hash]
            );
            console.log('👤 Создан админ: login "admin", пароль "admin123"');
        }

        // ПРОМОКОДЫ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS promos (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                type VARCHAR(20) NOT NULL DEFAULT 'percent',
                value INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // СТРАНИЦЫ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS pages (
                key VARCHAR(50) PRIMARY KEY,
                content TEXT NOT NULL
            );
        `);

        // НАСТРОЙКИ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS settings (
                key VARCHAR(100) PRIMARY KEY,
                value TEXT
            );
        `);

        // ТОЧКИ ВЫДАЧИ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS pickup_points (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL DEFAULT 'Пункт выдачи СДЭК',
                address TEXT NOT NULL,
                city VARCHAR(150),
                lat REAL,
                lng REAL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // КОММЕНТАРИИ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS comments (
                id SERIAL PRIMARY KEY,
                product_id INTEGER,
                user_login VARCHAR(100),
                user_name VARCHAR(255),
                text TEXT NOT NULL,
                rating INTEGER DEFAULT 5,
                images JSONB DEFAULT '[]',
                approved BOOLEAN DEFAULT false,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        await pool.query(`ALTER TABLE comments ADD COLUMN IF NOT EXISTS rating INTEGER DEFAULT 5`);
        await pool.query(`ALTER TABLE comments ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'`);

        // ИНДЕКСЫ
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_orders_user_login ON orders(user_login)`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_comments_product_id ON comments(product_id)`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_pickup_city ON pickup_points(city)`);

        console.log('✅ Таблицы в PostgreSQL успешно проверены/созданы (с индексами).');
    } catch (err) {
        console.error('❌ Ошибка инициализации базы данных:', err);
    }
}

initDB();

module.exports = pool;