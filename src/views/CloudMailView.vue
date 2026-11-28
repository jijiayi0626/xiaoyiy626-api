<script setup>
import { onMounted, ref } from 'vue';
import CodeExamples from '../components/CodeExamples.vue';

const activeTab = ref('token');
const loading = ref(false);
const result = ref(null);

const tokenDomain = ref('https://mail.inumc.dpdns.org');
const tokenEmail = ref('admin@inumc.dpdns.org');
const tokenPassword = ref('');
const publicToken = ref('');

const queryDomain = ref('https://mail.inumc.dpdns.org');
const emailToken = ref('');
const toEmail = ref('');
const sendEmailFilter = ref('');
const subjectFilter = ref('');
const emailType = ref('');
const emailIsDel = ref('');
const emailSize = ref(20);
const emailPage = ref(1);

const sendDomain = ref('https://mail.inumc.dpdns.org');
const userEmail = ref('admin@inumc.dpdns.org');
const userPassword = ref('');
const jwtToken = ref('');
const accountId = ref('');
const receiveEmail = ref('');
const subject = ref('');
const content = ref('');

function showResult(title, payload, isError = false) {
  result.value = {
    title,
    isError,
    loading: false,
    content: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
  };
}

function showLoading(title) {
  loading.value = true;
  result.value = { title, isError: false, loading: true, content: '请求中，请稍候…' };
}

function done() {
  loading.value = false;
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { response, data };
}

async function generateToken() {
  if (!tokenDomain.value.trim() || !tokenEmail.value.trim() || !tokenPassword.value.trim()) {
    showResult('参数缺失', '请填写 API 域名、管理员邮箱和密码', true);
    return;
  }
  try {
    showLoading('生成 Public Token…');
    const { response, data } = await requestJson(`${tokenDomain.value.trim()}/api/public/genToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tokenEmail.value.trim(),
        password: tokenPassword.value.trim(),
      }),
    });

    if (data && data.code === 200 && data.data && data.data.token) {
      publicToken.value = data.data.token;
      emailToken.value = data.data.token;
      queryDomain.value = tokenDomain.value.trim();
      try {
        localStorage.setItem('cloudmail_token', data.data.token);
        localStorage.setItem('cloudmail_domain', tokenDomain.value.trim());
      } catch {
        /* ignore */
      }
      showResult('生成成功', data, false);
    } else {
      showResult(`失败（${response.status}）`, data, true);
    }
  } catch (err) {
    showResult('请求失败', err.message, true);
  } finally {
    done();
  }
}

async function queryEmails() {
  if (!queryDomain.value.trim() || !emailToken.value.trim()) {
    showResult('参数缺失', '请填写 API 域名并先生成 Public Token', true);
    return;
  }
  const params = {};
  if (toEmail.value.trim()) params.toEmail = toEmail.value.trim();
  if (sendEmailFilter.value.trim()) params.sendEmail = sendEmailFilter.value.trim();
  if (subjectFilter.value.trim()) params.subject = subjectFilter.value.trim();
  if (emailType.value !== '') params.type = Number(emailType.value);
  if (emailIsDel.value !== '') params.isDel = Number(emailIsDel.value);
  if (emailSize.value) params.size = Number(emailSize.value);
  if (emailPage.value) params.num = Number(emailPage.value);

  try {
    showLoading('查询邮件…');
    const { response, data } = await requestJson(`${queryDomain.value.trim()}/api/public/emailList`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: emailToken.value.trim(),
      },
      body: JSON.stringify(params),
    });

    if (response.status === 401 || (data && data.code === 401)) {
      showResult('Token 无效', 'Public Token 无效或已被新生成的 Token 替换，请重新生成后再查询。', true);
      return;
    }

    let count = null;
    if (Array.isArray(data?.data)) count = data.data.length;
    else if (Array.isArray(data?.data?.list)) count = data.data.list.length;

    const title =
      count === null
        ? `结果（${response.status}）`
        : `查询成功：本页 ${count} 封（第 ${emailPage.value} 页）`;
    showResult(title, data, response.status !== 200);
  } catch (err) {
    showResult('请求失败', err.message, true);
  } finally {
    done();
  }
}

async function loginUser() {
  if (!sendDomain.value.trim() || !userEmail.value.trim() || !userPassword.value.trim()) {
    showResult('参数缺失', '请填写 API 域名、用户邮箱和密码', true);
    return;
  }
  try {
    showLoading('登录中…');
    const { response, data } = await requestJson(`${sendDomain.value.trim()}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: userEmail.value.trim(),
        password: userPassword.value.trim(),
      }),
    });
    if (data && data.code === 200 && data.data && data.data.token) {
      jwtToken.value = data.data.token;
      showResult('登录成功', data, false);
    } else {
      showResult(`登录失败（${response.status}）`, data, true);
    }
  } catch (err) {
    showResult('请求失败', err.message, true);
  } finally {
    done();
  }
}

async function getAccountList() {
  if (!sendDomain.value.trim() || !jwtToken.value.trim()) {
    showResult('参数缺失', '请先登录获取 JWT Token', true);
    return;
  }
  try {
    showLoading('获取账号列表…');
    const { response, data } = await requestJson(`${sendDomain.value.trim()}/api/account/list`, {
      method: 'GET',
      headers: { Authorization: jwtToken.value.trim() },
    });
    if (data && data.code === 200 && Array.isArray(data.data) && data.data.length) {
      accountId.value = data.data[0].accountId;
      showResult('账号列表', `${JSON.stringify(data, null, 2)}\n\n已自动填入账号 ID：${data.data[0].accountId}`, false);
    } else {
      showResult(`响应（${response.status}）`, data, response.status !== 200);
    }
  } catch (err) {
    showResult('请求失败', err.message, true);
  } finally {
    done();
  }
}

async function submitEmail() {
  if (
    !sendDomain.value.trim() ||
    !jwtToken.value.trim() ||
    !String(accountId.value).trim() ||
    !receiveEmail.value.trim() ||
    !subject.value.trim() ||
    !content.value.trim()
  ) {
    showResult('参数缺失', '请填写账号 ID、收件人、主题和内容', true);
    return;
  }
  const list = receiveEmail.value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  try {
    showLoading('发送中…');
    const { response, data } = await requestJson(`${sendDomain.value.trim()}/api/email/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: jwtToken.value.trim(),
      },
      body: JSON.stringify({
        accountId: Number(accountId.value),
        receiveEmail: list,
        subject: subject.value.trim(),
        content: content.value,
        sendType: 'send',
      }),
    });
    showResult(`响应（${response.status}）`, data, response.status !== 200);
  } catch (err) {
    showResult('请求失败', err.message, true);
  } finally {
    done();
  }
}

onMounted(() => {
  try {
    const savedToken = localStorage.getItem('cloudmail_token');
    const savedDomain = localStorage.getItem('cloudmail_domain');
    if (savedToken) emailToken.value = savedToken;
    if (savedDomain) {
      queryDomain.value = savedDomain;
      tokenDomain.value = savedDomain;
    }
  } catch {
    /* ignore */
  }
});

const codeTabs = [
  {
    key: 'sdk',
    label: 'JavaScript SDK',
    labelText: '使用 cloudmail-sdk.js（原项目内置）',
    code: `<!-- 1. 引入 SDK -->
<script src="cloudmail-sdk.js"><\/script>

<script>
// 2. 创建客户端
const client = new CloudMailClient('https://mail.inumc.dpdns.org');

// 3. 管理员生成 Public Token
const publicToken = await client.genPublicToken(
  'admin@example.com', 'admin_password'
);
console.log('Public Token:', publicToken);

// 4. 查询邮件
const emails = await client.queryEmails({
  toEmail: '%admin%',  // 模糊搜索
  type: 0,             // 0=收件, 1=发件
  timeSort: 'desc',
  size: 20
});
emails.forEach(e => console.log(e.subject, e.sendEmail));

// 5. 用户登录并发送邮件
const { token, user } = await client.login('user@example.com', 'password');
const accounts = await client.getAccountList();
await client.sendEmail({
  accountId: accounts[0].accountId,
  receiveEmail: ['recipient@example.com'],
  subject: '测试邮件',
  content: '<p>Hello</p>',
  text: '纯文本内容'
});
<\/script>`,
  },
  {
    key: 'curl',
    label: 'cURL',
    labelText: '命令行调用',
    code: `# 1. 生成 Public Token
curl -X POST 'https://mail.inumc.dpdns.org/api/public/genToken' \\
  -H 'Content-Type: application/json' \\
  -d '{"email": "admin@example.com", "password": "admin_password"}'

# 2. 查询邮件（需 Public Token）
curl -X POST 'https://mail.inumc.dpdns.org/api/public/emailList' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: YOUR_PUBLIC_TOKEN' \\
  -d '{"toEmail": "%admin%", "type": 0, "size": 20}'

# 3. 批量添加用户
curl -X POST 'https://mail.inumc.dpdns.org/api/public/addUser' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: YOUR_PUBLIC_TOKEN' \\
  -d '{"list": [{"email": "user1@example.com", "password": "123456"}]}'

# 4. 发送邮件（需 JWT Token）
curl -X POST 'https://mail.inumc.dpdns.org/api/email/send' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: YOUR_JWT_TOKEN' \\
  -d '{"accountId": 1, "receiveEmail": ["recipient@example.com"], "subject": "测试邮件", "content": "<p>内容</p>"}'`,
  },
  {
    key: 'fetch',
    label: 'fetch API',
    labelText: '浏览器端 fetch',
    code: `// 1. 生成 Public Token
const r1 = await fetch('https://mail.inumc.dpdns.org/api/public/genToken', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@example.com', password: 'admin_password' })
});
const publicToken = (await r1.json()).data.token;

// 2. 查询邮件
const r2 = await fetch('https://mail.inumc.dpdns.org/api/public/emailList', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': publicToken
  },
  body: JSON.stringify({ toEmail: '%admin%', size: 20 })
});
const emails = (await r2.json()).data;
console.log(emails);

// 3. 登录获取 JWT Token
const r3 = await fetch('https://mail.inumc.dpdns.org/api/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'user@example.com', password: 'password' })
});
const jwtToken = (await r3.json()).data.token;

// 4. 发送邮件
await fetch('https://mail.inumc.dpdns.org/api/email/send', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': jwtToken
  },
  body: JSON.stringify({
    accountId: 1,
    receiveEmail: ['recipient@example.com'],
    subject: '测试邮件',
    content: '<p>邮件内容</p>'
  })
});`,
  },
  {
    key: 'python',
    label: 'Python',
    labelText: 'Python requests',
    code: `import requests

BASE = 'https://mail.inumc.dpdns.org'

# 1. 生成 Public Token
r = requests.post(f'{BASE}/api/public/genToken',
    json={'email': 'admin@example.com', 'password': 'admin_password'})
public_token = r.json()['data']['token']
print('Public Token:', public_token)

# 2. 查询邮件
r = requests.post(f'{BASE}/api/public/emailList',
    headers={'Authorization': public_token},
    json={'toEmail': '%admin%', 'type': 0, 'size': 20})
for email in r.json()['data']:
    print(email['subject'], email['sendEmail'])

# 3. 批量添加用户
r = requests.post(f'{BASE}/api/public/addUser',
    headers={'Authorization': public_token},
    json={'list': [{'email': 'user1@example.com', 'password': '123456'}]})
print(r.json())

# 4. 登录并发送邮件
r = requests.post(f'{BASE}/api/login',
    json={'email': 'user@example.com', 'password': 'password'})
jwt_token = r.json()['data']['token']

r = requests.post(f'{BASE}/api/email/send',
    headers={'Authorization': jwt_token},
    json={
        'accountId': 1,
        'receiveEmail': ['recipient@example.com'],
        'subject': '测试邮件',
        'content': '<p>邮件内容</p>'
    })
print(r.json())`,
  },
  {
    key: 'php',
    label: 'PHP',
    labelText: 'PHP cURL',
    code: `<?php
$BASE = 'https://mail.inumc.dpdns.org';

// 1. 生成 Public Token
$ch = curl_init("$BASE/api/public/genToken");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode([
        'email' => 'admin@example.com',
        'password' => 'admin_password'
    ]),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json']
]);
$token = json_decode(curl_exec($ch), true)['data']['token'];
curl_close($ch);
echo "Public Token: $token\\n";

// 2. 查询邮件
$ch = curl_init("$BASE/api/public/emailList");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode(['toEmail' => '%admin%', 'size' => 20]),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        "Authorization: $token"
    ]
]);
$emails = json_decode(curl_exec($ch), true)['data'];
foreach ($emails as $email) {
    echo $email['subject'] . "\\n";
}
curl_close($ch);
?>`,
  },
];
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Cloud Mail</span>
      <h1>Cloud Mail API</h1>
      <p>
        基于 Cloudflare Workers 的邮箱服务接口，支持邮件发送、查询与用户管理。<br>
        <span style="color: var(--accent2);">Public Token 与 JWT Token 双重认证</span>
      </p>
      <p style="font-size: 0.82rem; margin-top: 0.4rem;">
        API 域名默认：<code style="color: var(--accent);">https://mail.inumc.dpdns.org</code>
      </p>
    </header>

    <div class="main-content">
      <div class="panel">
        <h2 class="panel-title">请求配置</h2>

        <div class="tab-buttons">
          <button class="tab-btn" :class="{ active: activeTab === 'token' }" @click="activeTab = 'token'">生成 Token</button>
          <button class="tab-btn" :class="{ active: activeTab === 'email' }" @click="activeTab = 'email'">查询邮件</button>
          <button class="tab-btn" :class="{ active: activeTab === 'send' }" @click="activeTab = 'send'">发送邮件</button>
        </div>

        <div v-show="activeTab === 'token'" class="test-pane" :class="{ active: activeTab === 'token' }">
          <div class="form-group">
            <label class="form-label">API 域名</label>
            <input v-model="tokenDomain" type="text" class="form-input" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">管理员邮箱</label>
              <input v-model="tokenEmail" type="email" class="form-input" />
            </div>
            <div class="form-group">
              <label class="form-label">管理员密码</label>
              <input v-model="tokenPassword" type="password" class="form-input" placeholder="输入管理员密码" />
            </div>
          </div>

          <button class="btn btn-warning" :disabled="loading" @click="generateToken">生成 Public Token</button>

          <div class="form-group" style="margin-top: 1rem; margin-bottom: 0;">
            <label class="form-label">Public Token</label>
            <input v-model="publicToken" type="text" class="form-input" placeholder="生成后会自动填入" readonly />
          </div>
        </div>

        <div v-show="activeTab === 'email'" class="test-pane" :class="{ active: activeTab === 'email' }">
          <div class="form-group">
            <label class="form-label">API 域名</label>
            <input v-model="queryDomain" type="text" class="form-input" placeholder="https://mail.inumc.dpdns.org" />
          </div>

          <div class="form-group">
            <label class="form-label">Public Token</label>
            <input v-model="emailToken" type="text" class="form-input" placeholder="从「生成 Token」获取" />
            <small style="color: var(--muted); font-size: 0.74rem;">重新生成 Token 后旧 Token 会立即失效。</small>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">收件人邮箱</label>
              <input v-model="toEmail" type="text" class="form-input" placeholder="如：%admin%" />
            </div>
            <div class="form-group">
              <label class="form-label">发件人邮箱</label>
              <input v-model="sendEmailFilter" type="text" class="form-input" placeholder="如：%@example.com" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">邮件主题</label>
            <input v-model="subjectFilter" type="text" class="form-input" placeholder="可选，支持模糊匹配" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">邮件类型</label>
              <select v-model="emailType" class="form-input">
                <option value="">全部</option>
                <option value="0">收件</option>
                <option value="1">发件</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">删除状态</label>
              <select v-model="emailIsDel" class="form-input">
                <option value="">全部</option>
                <option value="0">未删除</option>
                <option value="1">已删除</option>
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">每页数量</label>
              <input v-model.number="emailSize" type="number" class="form-input" min="1" max="100" />
            </div>
            <div class="form-group">
              <label class="form-label">页码</label>
              <input v-model.number="emailPage" type="number" class="form-input" min="1" />
            </div>
          </div>

          <button class="btn btn-warning" :disabled="loading" @click="queryEmails">查询邮件</button>
        </div>

        <div v-show="activeTab === 'send'" class="test-pane" :class="{ active: activeTab === 'send' }">
          <div class="form-group">
            <label class="form-label">API 域名</label>
            <input v-model="sendDomain" type="text" class="form-input" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">用户邮箱</label>
              <input v-model="userEmail" type="email" class="form-input" />
            </div>
            <div class="form-group">
              <label class="form-label">用户密码</label>
              <input v-model="userPassword" type="password" class="form-input" placeholder="输入密码" />
            </div>
          </div>

          <button class="btn btn-success" :disabled="loading" @click="loginUser">登录获取 JWT Token</button>

          <div class="form-group" style="margin-top: 1rem;">
            <label class="form-label">JWT Token</label>
            <input v-model="jwtToken" type="text" class="form-input" placeholder="登录后自动填入" readonly />
          </div>

          <hr style="border: none; border-top: 1px solid var(--rule); margin: 1.4rem 0;" />

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">账号 ID <span class="required-marker">(必需)</span></label>
              <input v-model="accountId" type="number" class="form-input" placeholder="从账号列表获取" />
            </div>
            <div class="form-group">
              <label class="form-label">收件人邮箱 <span class="required-marker">(必需)</span></label>
              <input v-model="receiveEmail" type="text" class="form-input" placeholder="多个用逗号分隔" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">邮件主题 <span class="required-marker">(必需)</span></label>
            <input v-model="subject" type="text" class="form-input" placeholder="测试邮件" />
          </div>

          <div class="form-group">
            <label class="form-label">邮件内容 (HTML) <span class="required-marker">(必需)</span></label>
            <textarea v-model="content" class="form-input" placeholder="<p>邮件内容</p>"></textarea>
          </div>

          <div style="display: flex; gap: 0.8rem; flex-wrap: wrap;">
            <button class="btn btn-secondary" :disabled="loading" @click="getAccountList">获取账号列表</button>
            <button class="btn" :disabled="loading" @click="submitEmail">发送邮件</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">响应结果</h2>

        <div v-if="result" class="result-area" style="margin-top: 0;">
          <div class="result-title">
            <span
              class="result-status"
              :class="result.loading ? '' : result.isError ? 'status-error' : 'status-success'"
            >
              {{ result.loading ? '请求中' : result.isError ? '失败' : '成功' }}
            </span>
            <span>{{ result.title }}</span>
          </div>
          <div class="result-content">{{ result.content }}</div>
        </div>
        <div v-else class="result-placeholder-small">点击左侧按钮查看结果</div>
      </div>
    </div>

    <CodeExamples
      :tabs="codeTabs"
      tip="提示：<code>JWT Token</code> 用于 <code>/api/*</code> 接口（通过登录获取）；<code>Public Token</code> 用于 <code>/api/public/*</code> 接口（需管理员账号生成）。"
    />
  </div>
</template>
