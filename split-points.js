const fs = require('fs');
const path = require('path');

// Читаем исходный файл
const content = fs.readFileSync('points.txt', 'utf8');
const lines = content.split('\n').map(l => l.trim()).filter(Boolean);

console.log(`Всего строк: ${lines.length}`);

const CHUNK_SIZE = 100;
const OUT_DIR = 'parts'; // Имя папки

// Создаем папку, если ее нет
if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR);
}

let fileIndex = 1;

for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
    const chunk = lines.slice(i, i + CHUNK_SIZE);
    const fileName = path.join(OUT_DIR, `part${fileIndex}.txt`); // Путь с папкой
    
    fs.writeFileSync(fileName, chunk.join('\n'), 'utf8');
    
    console.log(`✅ Создан файл: ${fileName} (строк: ${chunk.length})`);
    fileIndex++;
}

console.log('🎉 Разбивка завершена!');