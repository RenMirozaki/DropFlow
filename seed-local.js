const db = require('./database');

async function seed() {
    console.log('🚀 Заполняем локальную базу...');

    // 1. Категории
    const cats = ['Электроника', 'Товары для дома', 'Одежда'];
    for (const name of cats) {
        await db.query('INSERT INTO categories (name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
    }
    console.log('✅ Категории добавлены');

    // 2. Тестовые товары
    const products = [
        { name: 'Ночник с песком', category: 'Товары для дома', price: 490, old_price: 800, image: 'https://via.placeholder.com/300', description: 'Красивый ночник с песком.' },
        { name: 'AirPods Pro', category: 'Электроника', price: 2490, old_price: 4000, image: 'https://via.placeholder.com/300', description: 'Беспроводные наушники.' },
        { name: 'Термос', category: 'Товары для дома', price: 899, old_price: 1000, image: 'https://via.placeholder.com/300', description: 'Спортивный термос.' },
    ];
    for (const p of products) {
        await db.query(
            'INSERT INTO products (name, category, price, old_price, image, description, hidden) VALUES ($1,$2,$3,$4,$5,$6,$7)',
            [p.name, p.category, p.price, p.old_price, p.image, p.description, false]
        );
    }
    console.log('✅ Тестовые товары добавлены');

    // 3. Точки ПВЗ (пара штук для карты)
    const points = [
        { city: 'Москва', address: 'ул. Арбат, 10', name: 'ПВЗ Арбат', lat: 55.752, lng: 37.592 },
        { city: 'Санкт-Петербург', address: 'Невский пр., 20', name: 'ПВЗ Невский', lat: 59.934, lng: 30.335 },
    ];
    for (const p of points) {
        await db.query(
            'INSERT INTO pickup_points (city, address, name, lat, lng) VALUES ($1,$2,$3,$4,$5)',
            [p.city, p.address, p.name, p.lat, p.lng]
        );
    }
    console.log('✅ Тестовые ПВЗ добавлены');

    console.log('🎉 Готово! Теперь можно тестировать локально.');
    process.exit(0);
}

seed();