/**
 * Cloud Mail API SDK
 * 轻量级 JavaScript SDK，用于调用 Cloud Mail API
 * 
 * 使用示例：
 * const client = new CloudMailClient('https://mail.example.com');
 * 
 * // 用户登录
 * const jwtToken = await client.login('user@example.com', 'password');
 * 
 * // 发送邮件
 * await client.sendEmail({
 *   accountId: 1,
 *   receiveEmail: ['recipient@example.com'],
 *   subject: '测试邮件',
 *   content: '<p>Hello</p>'
 * });
 * 
 * // 管理员生成 Public Token
 * const publicToken = await client.genPublicToken('admin@example.com', 'admin_password');
 * 
 * // 查询邮件
 * const emails = await client.queryEmails({ toEmail: '%admin%', size: 20 });
 */

class CloudMailClient {
    /**
     * 创建 Cloud Mail 客户端
     * @param {string} baseUrl - API 基础地址，如 'https://mail.example.com'
     */
    constructor(baseUrl) {
        this.baseUrl = baseUrl.replace(/\/$/, ''); // 移除末尾斜杠
        this.jwtToken = null;
        this.publicToken = null;
    }

    /**
     * 设置 JWT Token（用于 /api/* 接口）
     * @param {string} token 
     */
    setJwtToken(token) {
        this.jwtToken = token;
    }

    /**
     * 设置 Public Token（用于 /api/public/* 接口）
     * @param {string} token 
     */
    setPublicToken(token) {
        this.publicToken = token;
    }

    /**
     * 通用请求方法
     * @private
     */
    async request(endpoint, options = {}) {
        const { method = 'GET', body, token } = options;
        
        const headers = {
            'Content-Type': 'application/json'
        };

        // 优先使用传入的 token，否则根据 endpoint 自动选择
        const authToken = token || (endpoint.startsWith('/api/public/') ? this.publicToken : this.jwtToken);
        if (authToken) {
            headers['Authorization'] = authToken;
        }

        const config = {
            method,
            headers
        };

        if (body && method !== 'GET') {
            config.body = JSON.stringify(body);
        }

        const response = await fetch(`${this.baseUrl}${endpoint}`, config);
        const result = await response.json();

        if (result.code !== 200) {
            const error = new Error(result.message || '请求失败');
            error.code = result.code;
            error.response = result;
            throw error;
        }

        return result;
    }

    // ==================== 用户认证 ====================

    /**
     * 用户登录，获取 JWT Token
     * @param {string} email - 用户邮箱
     * @param {string} password - 用户密码
     * @returns {Promise<{token: string, user: object}>}
     */
    async login(email, password) {
        const result = await this.request('/api/login', {
            method: 'POST',
            body: { email, password }
        });

        this.jwtToken = result.data.token;
        return result.data;
    }

    /**
     * 管理员生成 Public Token
     * @param {string} email - 管理员邮箱
     * @param {string} password - 管理员密码
     * @returns {Promise<string>} Public Token
     */
    async genPublicToken(email, password) {
        const result = await this.request('/api/public/genToken', {
            method: 'POST',
            body: { email, password }
        });

        this.publicToken = result.data.token;
        return result.data.token;
    }

    // ==================== 邮件操作 ====================

    /**
     * 发送邮件（需要 JWT Token）
     * @param {object} options - 邮件选项
     * @param {number} options.accountId - 发送账号 ID
     * @param {string[]} options.receiveEmail - 收件人邮箱数组
     * @param {string} options.subject - 邮件主题
     * @param {string} options.content - HTML 内容
     * @param {string} [options.text] - 纯文本内容（可选）
     * @returns {Promise<object>}
     */
    async sendEmail(options) {
        const { accountId, receiveEmail, subject, content, text } = options;

        if (!accountId || !receiveEmail || !subject || !content) {
            throw new Error('缺少必需参数: accountId, receiveEmail, subject, content');
        }

        const body = {
            accountId,
            receiveEmail: Array.isArray(receiveEmail) ? receiveEmail : [receiveEmail],
            subject,
            content,
            sendType: 'send'
        };

        if (text) body.text = text;

        const result = await this.request('/api/email/send', {
            method: 'POST',
            body
        });

        return result.data;
    }

    /**
     * 查询邮件（需要 Public Token）
     * @param {object} [filters] - 查询条件
     * @param {string} [filters.toEmail] - 收件人邮箱（支持模糊匹配）
     * @param {string} [filters.sendEmail] - 发件人邮箱（支持模糊匹配）
     * @param {string} [filters.subject] - 邮件主题（支持模糊匹配）
     * @param {number} [filters.type] - 邮件类型：0=收件，1=发件
     * @param {string} [filters.timeSort] - 时间排序：'asc' 或 'desc'
     * @param {number} [filters.num] - 页码，默认 1
     * @param {number} [filters.size] - 每页数量，默认 20
     * @returns {Promise<array>} 邮件列表
     */
    async queryEmails(filters = {}) {
        const params = {};
        
        // 只添加有值的参数
        const fields = ['toEmail', 'sendName', 'sendEmail', 'subject', 'content', 'timeSort', 'num', 'size'];
        fields.forEach(field => {
            if (filters[field] !== undefined && filters[field] !== '') {
                params[field] = filters[field];
            }
        });

        if (filters.type !== undefined && filters.type !== '') {
            params.type = filters.type;
        }

        if (filters.isDel !== undefined) {
            params.isDel = filters.isDel;
        }

        const result = await this.request('/api/public/emailList', {
            method: 'POST',
            body: params
        });

        return result.data;
    }

    // ==================== 用户管理 ====================

    /**
     * 批量添加用户（需要 Public Token）
     * @param {array} users - 用户列表
     * @param {string} users[].email - 邮箱地址
     * @param {string} [users[].password] - 密码（可选，不填自动生成）
     * @param {string} [users[].roleName] - 权限身份名（可选）
     * @returns {Promise<object>}
     */
    async addUsers(users) {
        if (!Array.isArray(users) || users.length === 0) {
            throw new Error('users 必须是非空数组');
        }

        const result = await this.request('/api/public/addUser', {
            method: 'POST',
            body: { list: users }
        });

        return result.data;
    }

    /**
     * 添加单个用户（需要 Public Token）
     * @param {string} email - 邮箱地址
     * @param {string} [password] - 密码（可选）
     * @param {string} [roleName] - 权限身份名（可选）
     * @returns {Promise<object>}
     */
    async addUser(email, password, roleName) {
        return this.addUsers([{ email, password, roleName }]);
    }

    // ==================== 账号管理 ====================

    /**
     * 获取账号列表（需要 JWT Token）
     * @returns {Promise<array>} 账号列表
     */
    async getAccountList() {
        const result = await this.request('/api/account/list', {
            method: 'GET'
        });

        return result.data;
    }

    // ==================== 工具方法 ====================

    /**
     * 检查是否已登录（有 JWT Token）
     * @returns {boolean}
     */
    isLoggedIn() {
        return !!this.jwtToken;
    }

    /**
     * 检查是否有 Public Token
     * @returns {boolean}
     */
    hasPublicToken() {
        return !!this.publicToken;
    }

    /**
     * 清除所有 Token
     */
    clearTokens() {
        this.jwtToken = null;
        this.publicToken = null;
    }
}

// 导出（支持 ES Module 和 CommonJS）
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CloudMailClient };
} else if (typeof window !== 'undefined') {
    window.CloudMailClient = CloudMailClient;
}