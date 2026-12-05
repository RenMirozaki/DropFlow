const fs = require('fs');
const axios = require('axios');
const db = require('./database');
require('dotenv').config();

const GEOCODER_KEY = 'd4ff7a48-1bd1-4139-976e-9c8ed522893d'; 

async function importPoints() {
    console.log('🚀 Начинаем импорт ПВЗ...');

    if (!fs.existsSync('points.txt')) {
        console.error('❌ Файл points.txt не найден!');
        return;
    }
    
    const content = fs.readFileSync('points.txt', 'utf8');
    // Разбиваем на строки и убираем пустые
    const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
    
    console.log(`📄 Найдено строк: ${lines.length}`);

    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < lines.length; i++) {
        let rawLine = lines[i];
        
        // Убираем точку с запятой в конце, если она есть
        rawLine = rawLine.replace(/;$/, '').trim();
        if (!rawLine) continue;

        // Пытаемся выделить город (до первой запятой)
        const firstComma = rawLine.indexOf(',');
        let city = 'Город не указан';
        let address = rawLine;

        if (firstComma !== -1) {
            city = rawLine.substring(0, firstComma).trim();
            address = rawLine.substring(firstComma + 1).trim();
        }

        try {
            // Отправляем ПОЛНЫЙ адрес в Геокодер
            const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${GEOCODER_KEY}&geocode=${encodeURIComponent(rawLine)}&format=json&limit=1`;
            const response = await axios.get(url);
            
            const geoObject = response.data.response.GeoObjectCollection.featureMember[0];
            
            if (!geoObject) {
                console.log(`⚠️ [${i + 1}] Не найдено: ${rawLine}`);
                errorCount++;
                continue;
            }

            const pos = geoObject.GeoObject.Point.pos.split(' ');
            const lng = parseFloat(pos[0]);
            const lat = parseFloat(pos[1]);

            // Сохраняем в базу
            await db.query(
                'INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1, $2, $3, $4, $5)',
                ['Пункт выдачи СДЭК', address, city, lat, lng]
            );

            successCount++;
            console.log(`✅ [${i + 1}/${lines.length}] ${rawLine.substring(0, 40)}... (${lat}, ${lng})`);

            // Задержка 200 мс, чтобы не превысить лимиты
            await new Promise(r => setTimeout(r, 200));

        } catch (err) {
            console.error(`❌ [${i + 1}] Ошибка: ${rawLine.substring(0, 30)}...`, err.message);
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