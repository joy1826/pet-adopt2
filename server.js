const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
app.use(express.json({ limit: '10mb' }));
// ===== 管理员权限检查 =====
function requireAdmin(req, res, next) {
    const username = getUser(req);
    if (!username) {
        return res.status(401).json({ error: '请先登录' });
    }
    const user = db.prepare('SELECT role FROM users WHERE username = ?').get(username);
    if (!user || user.role !== 'admin') {
        return res.status(403).json({ error: '需要管理员权限' });
    }
    next();
}

// ===== 简单 token（练习用，正式项目要用 JWT）=====
const tokens = new Map(); // token -> username

function getUser(req) {
    const auth = req.headers.authorization || '';
    const token = auth.replace('Bearer ', '');
    return tokens.get(token) || null;
}

// ===== 注册 =====
app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: '请填写用户名和密码' });
    }

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) {
        return res.status(400).json({ error: '用户名已存在' });
    }

    const hash = bcrypt.hashSync(password, 10);
    db.prepare('INSERT INTO users (username, password) VALUES (?, ?)').run(username, hash);
    res.json({ message: '注册成功' });
});

// ===== 登录 =====
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: '请填写用户名和密码' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !bcrypt.compareSync(password, user.password)) {
        return res.status(400).json({ error: '用户名或密码错误' });
    }
   if (user.status === 'disabled') {
        return res.status(403).json({ error: '账号已被禁用' });
    }

    const token = Math.random().toString(36).slice(2) + Date.now();
    tokens.set(token, username);
    res.json({ token, username, role: user.role });
});


// ===== 获取宠物列表 =====
app.get('/api/pets', (req, res) => {
    const { type, keyword } = req.query;
    let sql = 'SELECT * FROM pets WHERE 1=1';
    const params = [];

    if (type && type !== 'all') {
        sql += ' AND type = ?';
        params.push(type);
    }
    if (keyword) {
        sql += ' AND (type LIKE ? OR name LIKE ?)';
        params.push(`%${keyword}%`, `%${keyword}%`);
    }

    sql += ' ORDER BY id DESC';
    const pets = db.prepare(sql).all(...params);
    res.json(pets);
});

// ===== 发布宠物 =====
app.post('/api/pets', (req, res) => {
    const username = getUser(req);
    if (!username) {
        return res.status(401).json({ error: '请先登录' });
    }

    const { name, type, age, location, imageData } = req.body;
    if (!name || !type || !age || !location || !imageData) {
        return res.status(400).json({ error: '请填写完整信息' });
    }

    const result = db.prepare(`
        INSERT INTO pets (name, type, age, location, image_data, publisher, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(name, type, age, location, imageData, username, new Date().toLocaleDateString('zh-CN'));

    res.json({ id: result.lastInsertRowid, message: '发布成功' });
});

// ===== 删除宠物 =====
app.delete('/api/pets/:id', (req, res) => {
    const username = getUser(req);
    if (!username) {
        return res.status(401).json({ error: '请先登录' });
    }

    const pet = db.prepare('SELECT * FROM pets WHERE id = ?').get(req.params.id);
    if (!pet) {
        return res.status(404).json({ error: '宠物不存在' });
    }

    const user = db.prepare('SELECT role FROM users WHERE username = ?').get(username);
    if (pet.publisher !== username && user.role !== 'admin') {
        return res.status(403).json({ error: '只能删除自己发布的宠物' });
    }

    db.prepare('DELETE FROM pets WHERE id = ?').run(req.params.id);
    res.json({ message: '删除成功' });
});

// ===== 我发布的宠物 =====
app.get('/api/my-pets', (req, res) => {
    const username = getUser(req);
    if (!username) {
        return res.status(401).json({ error: '请先登录' });
    }

    const pets = db.prepare('SELECT * FROM pets WHERE publisher = ? ORDER BY id DESC').all(username);
    res.json(pets);
});
// ===== 管理员：统计 =====
app.get('/api/admin/stats', requireAdmin, (req, res) => {
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const petCount = db.prepare('SELECT COUNT(*) AS count FROM pets').get().count;
    const byType = db.prepare('SELECT type, COUNT(*) AS count FROM pets GROUP BY type').all();
    res.json({ userCount, petCount, byType });
});

// ===== 管理员：所有用户 =====
app.get('/api/admin/users', requireAdmin, (req, res) => {
    const users = db.prepare(`
        SELECT u.username, u.role, u.status,
               (SELECT COUNT(*) FROM pets p WHERE p.publisher = u.username) AS petCount
        FROM users u
        ORDER BY u.id
    `).all();
    res.json(users);
});
// ===== 管理员：所有宠物 =====
app.get('/api/admin/pets', requireAdmin, (req, res) => {
    const pets = db.prepare('SELECT * FROM pets ORDER BY id DESC').all();
    res.json(pets);
});
// ===== 管理员：禁用/启用用户 =====
app.post('/api/admin/users/:username/toggle', requireAdmin, (req, res) => {
    const target = req.params.username;
    const me = getUser(req);

    if (target === me) {
        return res.status(400).json({ error: '不能禁用自己' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(target);
    if (!user) {
        return res.status(404).json({ error: '用户不存在' });
    }
    if (user.role === 'admin') {
        return res.status(400).json({ error: '不能禁用管理员账号' });
    }

    const newStatus = user.status === 'disabled' ? 'active' : 'disabled';
    db.prepare('UPDATE users SET status = ? WHERE username = ?').run(newStatus, target);
    res.json({ message: newStatus === 'disabled' ? '已禁用' : '已启用', status: newStatus });
});

// ===== 管理员：删除用户（连同他的宠物）=====
app.delete('/api/admin/users/:username', requireAdmin, (req, res) => {
    const target = req.params.username;
    const me = getUser(req);

    if (target === me) {
        return res.status(400).json({ error: '不能删除自己' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(target);
    if (!user) {
        return res.status(404).json({ error: '用户不存在' });
    }
    if (user.role === 'admin') {
        return res.status(400).json({ error: '不能删除管理员账号' });
    }

    db.prepare('DELETE FROM pets WHERE publisher = ?').run(target);
    db.prepare('DELETE FROM users WHERE username = ?').run(target);
    res.json({ message: '用户及其宠物已删除' });
});

// ===== 管理员：设置/取消管理员 =====
app.post('/api/admin/users/:username/role', requireAdmin, (req, res) => {
    const target = req.params.username;
    const me = getUser(req);
    const { role } = req.body;

    if (target === me) {
        return res.status(400).json({ error: '不能修改自己的角色' });
    }
    if (role !== 'admin' && role !== 'user') {
        return res.status(400).json({ error: '角色只能是 admin 或 user' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(target);
    if (!user) {
        return res.status(404).json({ error: '用户不存在' });
    }

    db.prepare('UPDATE users SET role = ? WHERE username = ?').run(role, target);
    res.json({ message: role === 'admin' ? '已设为管理员' : '已取消管理员' });
});
// ===== 发送消息 =====
app.post('/api/messages', (req, res) => {
    const sender = getUser(req);
    if (!sender) {
        return res.status(401).json({ error: '请先登录' });
    }

    const { receiver, petId, content } = req.body;
    if (!receiver || !content || !content.trim()) {
        return res.status(400).json({ error: '接收者和内容不能为空' });
    }
    if (receiver === sender) {
        return res.status(400).json({ error: '不能给自己发消息' });
    }

    const target = db.prepare('SELECT username FROM users WHERE username = ?').get(receiver);
    if (!target) {
        return res.status(404).json({ error: '接收者不存在' });
    }

    db.prepare(`
        INSERT INTO messages (sender, receiver, pet_id, content, created_at)
        VALUES (?, ?, ?, ?, ?)
    `).run(sender, receiver, petId || null, content.trim(), new Date().toLocaleString('zh-CN'));

    res.json({ message: '发送成功' });
});

// ===== 会话列表（我和谁聊过）=====
app.get('/api/messages/conversations', (req, res) => {
    const me = getUser(req);
    if (!me) {
        return res.status(401).json({ error: '请先登录' });
    }

    // 找出所有和我有关的消息，按对方分组，取最新一条
    const rows = db.prepare(`
        SELECT
            CASE WHEN sender = ? THEN receiver ELSE sender END AS other,
            content,
            created_at,
            MAX(id) AS last_id
        FROM messages
        WHERE sender = ? OR receiver = ?
        GROUP BY other
        ORDER BY last_id DESC
    `).all(me, me, me);

    res.json(rows);
});

// ===== 和某人的聊天记录 =====
app.get('/api/messages/with/:username', (req, res) => {
    const me = getUser(req);
    if (!me) {
        return res.status(401).json({ error: '请先登录' });
    }

    const other = req.params.username;
    const rows = db.prepare(`
        SELECT * FROM messages
        WHERE (sender = ? AND receiver = ?)
           OR (sender = ? AND receiver = ?)
        ORDER BY id ASC
    `).all(me, other, other, me);

    res.json(rows);
});
// ===== 托管前端 =====
app.use(express.static(__dirname + '/..'));

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`服务器已启动：http://localhost:${PORT}`);
});
