console.log('script.js 加载成功了！');

let pets = [];
let currentFilter = 'all';
let searchKeyword = '';
let currentUser = null;
let currentToken = localStorage.getItem('token') || '';

// ===== 工具：带 token 的 fetch =====
async function api(url, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (currentToken) {
        headers['Authorization'] = 'Bearer ' + currentToken;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || '请求失败');
    }
    return data;
}

// ===== 首页宠物列表 =====
async function showPets() {
    let petList = document.getElementById("petList");
    petList.innerHTML = '<p style="grid-column:1/-1;color:#999;">加载中...</p>';

    try {
        let url = '/api/pets';
        const params = new URLSearchParams();
        if (currentFilter !== 'all') params.set('type', currentFilter);
        if (searchKeyword !== '') params.set('keyword', searchKeyword);
        if (params.toString()) url += '?' + params.toString();

        pets = await api(url);
    } catch (e) {
        petList.innerHTML = `<p style="grid-column:1/-1;color:red;">加载失败：${e.message}</p>`;
        return;
    }

    if (pets.length === 0) {
        petList.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
                <span class="empty-icon">🐾</span>
                <p style="font-size:16px; font-weight:500;">暂无宠物等待领养</p>
                <p style="font-size:13px; color:#bbb;">点击「发布」来分享第一只宠物吧</p>
            </div>`;
        return;
    }

    let html = '';
    pets.forEach(pet => {
        html += `
            <div>
                <img src="${pet.image_data || 'https://via.placeholder.com/200'}" width="200">
                <h3>${pet.name}</h3>
                <p>种类：${pet.type}</p>
                <p>年龄：${pet.age}</p>
                <p>地点：${pet.location}</p>
                <p style="font-size:12px; color:#999;">发布时间：${pet.created_at || '未知'}</p>
                <p style="font-size:12px; color:#666;">发布者：${pet.publisher || '未知'}</p>
                <button onclick="viewDetail(${pet.id})">查看详情</button>
                <button class="delete-btn" onclick="deletePet(${pet.id})">🗑️ 删除</button>
            </div>`;
    });
    petList.innerHTML = html;
}

// ===== 宠物详情弹窗 =====
let currentDetailPet = null;

async function viewDetail(id) {
    let pet = pets.find(p => p.id === id);
    if (!pet) return;
    currentDetailPet = pet;

    // 移除旧弹窗
    let old = document.getElementById('petModal');
    if (old) old.remove();

    let modal = document.createElement('div');
    modal.id = 'petModal';
    modal.className = 'modal-mask';
    modal.innerHTML = `
        <div class="modal-box">
            <button class="modal-close" onclick="closePetModal()">✕</button>
            <img src="${pet.image_data || 'https://via.placeholder.com/400'}" alt="${pet.name}">
            <div class="modal-body">
                <h3>🐕 ${escapeHtml(pet.name)}</h3>
                <div class="modal-meta-row">
                    <span class="meta-chip">${escapeHtml(pet.type)}</span>
                    <span class="meta-chip">${escapeHtml(pet.age)} 岁</span>
                    <span class="meta-chip">📍 ${escapeHtml(pet.location)}</span>
                </div>
                <p style="font-size:13px;color:#999;margin-bottom:12px;">
                    发布者：${escapeHtml(pet.publisher)} · 发布时间：${pet.created_at || '未知'}
                </p>
                <div class="chat-area">
                    <div class="chat-title">💬 联系发布者</div>
                    <div id="chatMessages" class="chat-messages">
                        <p style="color:#999;font-size:13px;">加载中...</p>
                    </div>
                    <div class="chat-input-row">
                        <input id="chatInput" placeholder="输入消息..." onkeydown="if(event.key==='Enter') sendMessage()">
                        <button onclick="sendMessage()">发送</button>
                    </div>
                    <div id="chatHint" class="chat-hint"></div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    if (!currentUser) {
        document.getElementById('chatMessages').innerHTML = '<p style="color:#999;font-size:13px;">请先登录后再联系发布者</p>';
        document.getElementById('chatInput').disabled = true;
        document.querySelector('.chat-input-row button').disabled = true;
    } else if (currentUser === pet.publisher) {
        document.getElementById('chatMessages').innerHTML = '<p style="color:#999;font-size:13px;">这是你发布的宠物，买家消息请到「我的 → 我的消息」查看</p>';
        document.getElementById('chatInput').disabled = true;
        document.querySelector('.chat-input-row button').disabled = true;
    } else {
        await loadChatMessages(pet.publisher);
    }
}


function closePetModal() {
    let modal = document.getElementById('petModal');
    if (modal) modal.remove();
    currentDetailPet = null;
}

async function loadChatMessages(otherUser) {
    const box = document.getElementById('chatMessages');
    try {
        const msgs = await api('/api/messages/with/' + encodeURIComponent(otherUser));
        if (msgs.length === 0) {
            box.innerHTML = '<p style="color:#999;font-size:13px;">还没有聊天记录，发第一条消息吧</p>';
            return;
        }
        box.innerHTML = msgs.map(m => `
            <div class="chat-item ${m.sender === currentUser ? 'mine' : 'theirs'}">
                ${escapeHtml(m.content)}
                <span class="time">${m.created_at || ''}</span>
            </div>
        `).join('');
        box.scrollTop = box.scrollHeight;
    } catch (e) {
        box.innerHTML = `<p style="color:red;font-size:13px;">加载失败：${e.message}</p>`;
    }
}

async function sendMessage() {
    if (!currentUser) return;
    if (!currentDetailPet) return;

    const input = document.getElementById('chatInput');
    const content = input.value.trim();
    if (!content) return;

    try {
        await api('/api/messages', {
            method: 'POST',
            body: JSON.stringify({
                receiver: currentDetailPet.publisher,
                petId: currentDetailPet.id,
                content: content
            })
        });
        input.value = '';
        await loadChatMessages(currentDetailPet.publisher);
    } catch (e) {
        alert('发送失败：' + e.message);
    }
}

// 防 XSS：转义 HTML
function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ===== 筛选 / 搜索 =====
function filterPets(type) {
    currentFilter = type;

    let buttons = document.querySelectorAll('.filter-buttons button');
    buttons.forEach(btn => btn.classList.remove('active-filter'));
    buttons.forEach(btn => {
        let btnText = btn.textContent.trim();
        if (btnText === '全部' && type === 'all') {
            btn.classList.add('active-filter');
        } else if (btnText.includes(type)) {
            btn.classList.add('active-filter');
        }
    });

    showPets();
}

function searchPets() {
    searchKeyword = document.getElementById('searchInput').value.trim();
    showPets();
}

// ===== 发布 =====
async function addPet() {
    if (!currentUser) {
        alert('请先登录再发布宠物！');
        return;
    }

    let name = document.getElementById("petName").value.trim();
    let type = document.getElementById("petType").value.trim();
    let age = document.getElementById("petAge").value.trim();
    let location = document.getElementById("petLocation").value.trim();
    let imageFile = document.getElementById("petImage").files[0];

    if (!name || !type || !age || !location) {
        alert('请填写完整信息（名字、类型、年龄、地点）');
        return;
    }
    if (!imageFile) {
        alert('请选择一张图片');
        return;
    }

    let reader = new FileReader();
    reader.onload = async function(e) {
        try {
            await api('/api/pets', {
                method: 'POST',
                body: JSON.stringify({
                    name, type, age, location,
                    imageData: e.target.result
                })
            });
            alert('发布成功！✅');
            document.getElementById("petName").value = '';
            document.getElementById("petType").value = '';
            document.getElementById("petAge").value = '';
            document.getElementById("petLocation").value = '';
            document.getElementById("petImage").value = '';
            showPets();
        } catch (err) {
            alert('发布失败：' + err.message);
        }
    };
    reader.onerror = function() {
        alert('图片读取失败，请重试');
    };
    reader.readAsDataURL(imageFile);
}

// ===== 删除 =====
async function deletePet(id) {
    if (!currentUser) {
        alert('请先登录');
        return;
    }
    if (!confirm('确定要删除这只宠物吗？')) return;

    try {
        await api('/api/pets/' + id, { method: 'DELETE' });
        alert('删除成功');
        showPets();
        if (document.getElementById('pageProfile').style.display !== 'none') {
            showMyPets();
        }
    } catch (err) {
        alert('删除失败：' + err.message);
    }
}

// ===== 注册 =====
async function register() {
    let username = document.getElementById("regUsername").value.trim();
    let password = document.getElementById("regPassword").value.trim();

    if (!username || !password) {
        alert('请填写用户名和密码');
        return;
    }

    try {
        await api('/api/register', {
            method: 'POST',
            body: JSON.stringify({ username, password })
        });
        alert('注册成功！请登录');
    } catch (err) {
        alert('注册失败：' + err.message);
    }
}

// ===== 登录 =====
async function login() {
    let username = document.getElementById("regUsername").value.trim();
    let password = document.getElementById("regPassword").value.trim();

    if (!username || !password) {
        alert('请填写用户名和密码');
        return;
    }

    try {
        const data = await api('/api/login', {
            method: 'POST',
            body: JSON.stringify({ username, password })
        });
        currentUser = data.username;
        currentToken = data.token;
        localStorage.setItem('token', currentToken);
        localStorage.setItem('currentUser', currentUser);
        updateUI();
        showPets();
        alert('登录成功！欢迎 ' + currentUser);
    } catch (err) {
        alert('登录失败：' + err.message);
    }
}

// ===== 退出 =====
function logout() {
    currentUser = null;
    currentToken = '';
    localStorage.removeItem('token');
    localStorage.removeItem('currentUser');
    updateUI();
    alert('已退出');
}

// ===== 检查登录状态 =====
function checkLogin() {
    let saved = localStorage.getItem('currentUser');
    if (saved && currentToken) {
        currentUser = saved;
    } else {
        currentUser = null;
    }
    updateUI();
}

// ===== 更新界面 =====
function updateUI() {
    let loginForm = document.getElementById('loginForm');
    let userInfo = document.getElementById('userInfo');
    let displayUser = document.getElementById('displayUser');

    if (currentUser) {
        loginForm.style.display = 'none';
        userInfo.style.display = 'flex';
        displayUser.textContent = '👤 ' + currentUser;
    } else {
        loginForm.style.display = 'block';
        userInfo.style.display = 'none';
    }
}

// ===== 页面切换 =====
function switchPage(page) {
    document.getElementById('pageHome').style.display = 'none';
    document.getElementById('pagePublish').style.display = 'none';
    document.getElementById('pageProfile').style.display = 'none';

    if (page === 'home') {
        document.getElementById('pageHome').style.display = 'block';
        showPets();
    } else if (page === 'publish') {
        document.getElementById('pagePublish').style.display = 'block';
    } else if (page === 'profile') {
        document.getElementById('pageProfile').style.display = 'block';
        showMyPets();
    }

    let btns = document.querySelectorAll('.nav-btn');
    btns.forEach(btn => btn.classList.remove('active'));
    if (page === 'home') btns[0].classList.add('active');
    else if (page === 'publish') btns[1].classList.add('active');
    else if (page === 'profile') btns[2].classList.add('active');
}

// ===== 我的页面 =====
async function showMyPets() {
    let container = document.getElementById('myPetList');
    let username = document.getElementById('profileUsername');
    let petCount = document.getElementById('profilePetCount');

    if (!currentUser || !currentToken) {
        document.getElementById('profileLoginRequired').style.display = 'block';
        document.getElementById('profileInfo').style.display = 'none';
        container.innerHTML = '';
        return;
    }

    document.getElementById('profileLoginRequired').style.display = 'none';
    document.getElementById('profileInfo').style.display = 'block';
    username.textContent = currentUser;
    loadConversations();
    try {
        const myPets = await api('/api/my-pets');
        petCount.textContent = myPets.length;

        if (myPets.length === 0) {
            container.innerHTML = '<p style="color:#999;">你还没有发布过宠物</p>';
        } else {
            let html = '';
            myPets.forEach(pet => {
                html += `
                    <div style="border:1px solid #ddd; border-radius:10px; padding:15px; margin:10px 0;">
                        <img src="${pet.image_data || 'https://via.placeholder.com/200'}" width="150">
                        <h3>${pet.name}</h3>
                        <p>种类：${pet.type}</p>
                        <p>年龄：${pet.age}</p>
                        <p>地点：${pet.location}</p>
                        <button class="delete-btn" onclick="deletePet(${pet.id})">🗑️ 删除</button>
                    </div>`;
            });
            container.innerHTML = html;
        }
    } catch (err) {
        container.innerHTML = `<p style="color:red;">加载失败：${err.message}</p>`;
    }
}

// ===== 页面加载 =====
showPets();
checkLogin();
console.log('页面加载完成！');
// ===== 我的页面：消息列表 =====
let chatWithUser = null;

async function loadConversations() {
    const box = document.getElementById('conversationList');
    if (!box) return;
    box.innerHTML = '<p style="color:#999;font-size:13px;text-align:center;padding:12px;">加载中...</p>';

    try {
        const list = await api('/api/messages/conversations');
        if (list.length === 0) {
            box.innerHTML = '<p style="color:#aaa;font-size:13px;text-align:center;padding:16px;">还没有消息，去宠物详情页联系发布者吧</p>';
            return;
        }
        box.innerHTML = list.map(c => {
            const initial = c.other.charAt(0).toUpperCase();
            return `
            <div class="conv-item" onclick="openChat('${escapeHtml(c.other)}')">
                <div class="conv-avatar">${initial}</div>
                <div class="conv-main">
                    <div class="conv-name">${escapeHtml(c.other)}</div>
                    <div class="conv-preview">${escapeHtml(c.content)}</div>
                </div>
                <div class="conv-time">${c.created_at || ''}</div>
            </div>`;
        }).join('');
    } catch (e) {
        box.innerHTML = `<p style="color:red;font-size:13px;text-align:center;">加载失败：${e.message}</p>`;
    }
}

async function openChat(username) {
    chatWithUser = username;
    const panel = document.getElementById('chatPanel');
    panel.style.display = 'block';
    panel.innerHTML = `
        <div class="chat-panel-header">
            <strong>💬 与 ${escapeHtml(username)} 的对话</strong>
            <button class="chat-close-btn" onclick="closeChatPanel()">关闭</button>
        </div>
        <div id="chatHistory" class="chat-messages"></div>
        <div class="chat-input-row">
            <input id="profileChatInput" placeholder="输入消息..." onkeydown="if(event.key==='Enter') sendProfileMessage()">
            <button onclick="sendProfileMessage()">发送</button>
        </div>
    `;
    await loadProfileChat();
}
function closeChatPanel() {
    chatWithUser = null;
    document.getElementById('chatPanel').style.display = 'none';
}

async function loadProfileChat() {
    const box = document.getElementById('chatHistory');
    if (!box || !chatWithUser) return;
    box.innerHTML = '<p style="color:#999;font-size:13px;">加载中...</p>';

    try {
        const msgs = await api('/api/messages/with/' + encodeURIComponent(chatWithUser));
        if (msgs.length === 0) {
            box.innerHTML = '<p style="color:#999;font-size:13px;">还没有聊天记录</p>';
            return;
        }
        box.innerHTML = msgs.map(m => `
            <div class="chat-item ${m.sender === currentUser ? 'mine' : 'theirs'}">
                ${escapeHtml(m.content)}
                <span class="time">${m.created_at || ''}</span>
            </div>
        `).join('');
        box.scrollTop = box.scrollHeight;
    } catch (e) {
        box.innerHTML = `<p style="color:red;font-size:13px;">加载失败：${e.message}</p>`;
    }
}

async function sendProfileMessage() {
    if (!chatWithUser || !currentUser) return;
    const input = document.getElementById('profileChatInput');
    const content = input.value.trim();
    if (!content) return;

    try {
        await api('/api/messages', {
            method: 'POST',
            body: JSON.stringify({
                receiver: chatWithUser,
                content: content
            })
        });
        input.value = '';
        await loadProfileChat();
        await loadConversations();
    } catch (e) {
        alert('发送失败：' + e.message);
    }
}
