const fs = require('fs');
const axios = require('axios');
const db = require('./database');
require('dotenv').config();

// Твой ключ Геокодера (можно использовать тот же, что и для карт, если он подходит)
// Если не работает, получи отдельный ключ для "JavaScript API и HTTP Геокодер"
const GEOCODER_KEY = 'd4ff7a48-1bd1-4139-976e-9c8ed522893d'; 

async function importPoints() {
    console.log('🚀 Начинаем импорт ПВЗ...');

    // Читаем файл
    if (!fs.existsSync('points.txt')) {
        console.error('❌ Файл points.txt не найден в корне проекта!');
        return;
    }
    
    const content = fs.readFileSync('points.txt', 'utf8');
    const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
    
    console.log(`📄 Найдено строк: ${lines.length}`);

    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const parts = line.split(';').map(s => s.trim());
        
        // Пропускаем заголовок или пустые строки
        if (!parts[0] || parts[0].toLowerCase() === 'город' || parts.length < 3) continue;

        const city = parts[0];
        const name = parts[1];
        const address = parts[2];

        // Полный адрес для геокодера
        const fullAddress = `${city}, ${address}`;

        try {
            // Запрос к Яндекс Геокодеру
            const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${GEOCODER_KEY}&geocode=${encodeURIComponent(fullAddress)}&format=json&limit=1`;
            const response = await axios.get(url);
            
            const geoObject = response.data.response.GeoObjectCollection.featureMember[0];
            
            if (!geoObject) {
                console.log(`⚠️ [${i + 1}] Не найдено: ${fullAddress}`);
                errorCount++;
                continue;
            }

            // Координаты приходят в формате "долгота широта" (lng lat)
            const pos = geoObject.GeoObject.Point.pos.split(' ');
            const lng = parseFloat(pos[0]);
            const lat = parseFloat(pos[1]);

            // Сохраняем в базу
            await db.query(
                'INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1, $2, $3, $4, $5)',
                [name || 'Пункт выдачи СДЭК', address, city, lat, lng]
            );

            successCount++;
            console.log(`✅ [${i + 1}/${lines.length}] Сохранено: ${fullAddress} (${lat}, ${lng})`);

            // Небольшая задержка, чтобы не превысить лимиты API
            await new Promise(r => setTimeout(r, 100));

        } catch (err) {
            console.error(`❌ [${i + 1}] Ошибка при обработке: ${fullAddress}`, err.message);
            errorCount++;
        }
    }

    console.log('\n========================================');
    console.log(`🎉 Импорт завершен!`);
    console.log(`✅ Успешно: ${successCount}`);
    console.log(`❌ Ошибок: ${errorCount}`);
    console.log('========================================');
    process.exit(0);
}

importPoints();