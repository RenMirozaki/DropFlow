const fs = require('fs');
const path = require('path');
const db = require('./database');
require('dotenv').config();

async function importCdek() {
    console.log('🚀 Начинаем импорт ПВЗ СДЭК из JSON...');

    if (!fs.existsSync('cdek-offices.json')) {
        console.error('❌ Файл cdek-offices.json не найден!');
        return;
    }

    let data;
    try {
        const content = fs.readFileSync('cdek-offices.json', 'utf8');
        data = JSON.parse(content);
    } catch (e) {
        console.error('❌ Ошибка чтения JSON.', e.message);
        return;
    }

    // Универсальный поиск массива с точками
    let points = [];
    if (Array.isArray(data)) {
        points = data;
    } else if (data.pvz && Array.isArray(data.pvz)) {
        points = data.pvz; // <--- Вот наш ключ
    } else if (data.items && Array.isArray(data.items)) {
        points = data.items;
    } else if (data.data && Array.isArray(data.data)) {
        points = data.data;
    } else if (data.offices && Array.isArray(data.offices)) {
        points = data.offices;
    } else {
        console.error('❌ Не удалось найти массив с точками. Проверьте структуру JSON.');
        return;
    }
    
    console.log(`📄 Найдено точек в JSON: ${points.length}`);

    let added = 0;
    let skipped = 0;
    let errors = 0;

    for (const point of points) {
        if (!point.coordX || !point.coordY) {
            continue;
        }

        const city = point.city || 'Город не указан';
        const address = point.address || point.fullAddress || 'Адрес не указан';
        const name = point.name || 'ПВЗ СДЭК';
        const lat = parseFloat(point.coordY);
        const lng = parseFloat(point.coordX);

        try {
            const check = await db.query(
                'SELECT id FROM pickup_points WHERE city = $1 AND address = $2',
                [city, address]
            );

            if (check.rows.length > 0) {
                skipped++;
                continue;
            }

            await db.query(
                'INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1, $2, $3, $4, $5)',
                [name, address, city, lat, lng]
            );
            added++;

            if (added % 100 === 0) {
                console.log(`✅ Добавлено ${added} точек... (пропущено дублей: ${skipped})`);
            }

        } catch (err) {
            console.error(`❌ Ошибка при добавлении: ${city}, ${address}`, err.message);
            errors++;
        }
    }

    console.log('\n========================================');
    console.log(`🎉 Импорт завершен!`);
    console.log(`✅ Добавлено новых точек: ${added}`);
    console.log(`⏭️ Пропущено (уже были): ${skipped}`);
    console.log(`❌ Ошибок: ${errors}`);
    console.log('========================================');
    process.exit(0);
}

importCdek();