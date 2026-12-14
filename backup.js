// backup.js — DropFlow
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const dbName = process.env.DB_NAME || 'dropflow';
const dbUser = process.env.DB_USER || 'postgres';
const dbHost = process.env.DB_HOST || 'localhost';
const backupDir = path.join(__dirname, 'backups');

// Создаем папку для бэкапов, если её нет
if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir);
}

// Формируем имя файла с датой
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const filename = path.join(backupDir, `dropflow-backup-${timestamp}.sql`);

// Команда для pg_dump (Windows и Linux)
const cmd = `pg_dump -U ${dbUser} -h ${dbHost} -d ${dbName} -f "${filename}"`;

console.log(`⏳ Начинаю бэкап базы "${dbName}"...`);

exec(cmd, { env: { ...process.env, PGPASSWORD: process.env.DB_PASSWORD } }, (error, stdout, stderr) => {
    if (error) {
        console.error(`❌ Ошибка бэкапа: ${error.message}`);
        return;
    }
    if (stderr) {
        console.warn(`⚠️ Предупреждение: ${stderr}`);
    }
    console.log(`✅ Бэкап успешно сохранён: ${filename}`);
    
    // Опционально: удаление старых бэкапов (старше 7 дней)
    const files = fs.readdirSync(backupDir);
    const now = Date.now();
    files.forEach(file => {
        const filePath = path.join(backupDir, file);
        const stats = fs.statSync(filePath);
        if (now - stats.mtimeMs > 7 * 24 * 60 * 60 * 1000) {
            fs.unlinkSync(filePath);
            console.log(`🗑️ Удалён старый бэкап: ${file}`);
        }
    });
});