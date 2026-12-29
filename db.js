const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'pets.db'));

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT DEFAULT 'user'
    );
`);

db.exec(`
    CREATE TABLE IF NOT EXISTS pets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        age TEXT NOT NULL,
        location TEXT NOT NULL,
        image_data TEXT,
        publisher TEXT NOT NULL,
        created_at TEXT
    );
`);

// 如果还没有管理员，创建一个 admin / 123456
const admin = db.prepare("SELECT * FROM users WHERE username = 'admin'").get();
if (!admin) {
    const hash = bcrypt.hashSync('123456', 10);
    db.prepare("INSERT INTO users (username, password, role) VALUES (?, ?, 'admin')").run('admin', hash);
    console.log('已创建管理员账号：admin / 123456');
}
// 如果 users 表还没有 status 字段，就加上
const userCols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
if (!userCols.includes('status')) {
    db.exec("ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'active'");
    console.log('已为 users 表添加 status 字段');
}
// 建表：私信消息
db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender TEXT NOT NULL,
        receiver TEXT NOT NULL,
        pet_id INTEGER,
        content TEXT NOT NULL,
        created_at TEXT
    );
`);

module.exports = db;
