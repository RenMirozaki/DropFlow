const fs = require('fs');
const axios = require('axios');
const db = require('./database');
const path = require('path')
require('dotenv').config();

const GEOCODER_KEY = 'd4ff7a48-1bd1-4139-976e-9c8ed522893d'; 

async function importPoints() {
    console.log('🚀 Начинаем импорт ПВЗ (ТЕСТОВЫЙ РЕЖИМ)...');

    // Берем имя файла из аргументов, по умолчанию ищем в папке parts
    let fileName = process.argv[2] || 'part1.txt';
    if (!fileName.includes('/') && !fileName.includes('\\')) {
        fileName = path.join('parts', fileName); // Если имя без пути, ищем в папке parts
    }

    if (!fs.existsSync(fileName)) {
        console.error(`❌ Файл ${fileName} не найден!`);
        return;
    }
    
    const content = fs.readFileSync(fileName, 'utf8');
    // ... (остальной код без изменений)
    const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
    
    console.log(`📄 Найдено строк в файле ${fileName}: ${lines.length}`);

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
            // ===== ЗАГЛУШКА (НЕ ОТПРАВЛЯЕТ ЗАПРОС В ЯНДЕКС) =====
            console.log(`[ТЕСТ] [${i + 1}/${lines.length}] Город: ${city} | Адрес: ${address}`);
            successCount++;
            continue; // Пропускаем реальный запрос и сохранение в БД
            // ====================================================

            /* 
            // ЭТОТ КОД НУЖНО БУДЕТ РАСКОММЕНТИРОВАТЬ ЗАВТРА, КОГДА УБЕРЕМ ЗАГЛУШКУ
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

            await db.query(
                'INSERT INTO pickup_points (name, address, city, lat, lng) VALUES ($1, $2, $3, $4, $5)',
                ['Пункт выдачи СДЭК', address, city, lat, lng]
            );

            successCount++;
            console.log(`✅ [${i + 1}/${lines.length}] ${rawLine.substring(0, 40)}... (${lat}, ${lng})`);

            await new Promise(r => setTimeout(r, 200));
            */

        } catch (err) {
            console.error(`❌ [${i + 1}] Ошибка: ${rawLine.substring(0, 30)}...`, err.message);
            errorCount++;
        }
    }

    console.log('\n========================================');
    console.log(`🎉 ТЕСТ ЗАВЕРШЕН!`);
    console.log(`✅ Успешно обработано строк: ${successCount}`);
    console.log(`❌ Ошибок: ${errorCount}`);
    console.log('========================================');
    process.exit(0);
}

importPoints();