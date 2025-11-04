// 用户认证系统 JavaScript

// 用户数据存储（实际项目中应使用后端数据库）
class AuthSystem {
    constructor() {
        this.supabase = window.supabaseClient || null;
        this.useSupabase = !!this.supabase;
        this.users = this.useSupabase ? [] : JSON.parse(localStorage.getItem('users') || '[]');
        // 优先从localStorage读取，如果没有则从sessionStorage读取（Supabase会管理会话令牌）
        this.currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null') || 
                          JSON.parse(sessionStorage.getItem('currentUser') || 'null');
        this.init();
    }

    async init() {
        // 开发环境登录跳过（在访问控制之前应用）
        this.applyDevLoginBypass();

        // 检查访问控制
        await this.checkAccess();
        
        // 绑定事件监听器
        this.bindEvents();
        
        // 初始化密码强度检查
        this.initPasswordStrength();

        // 开发环境跳过登录按钮已移除

        // 更新头部用户信息（如果已登录且存在该区域）
        this.renderHeaderUser();
    }

    // 判断是否是开发环境
    isDevEnvironment() {
        const host = window.location.hostname;
        const isLocalHost = host === 'localhost' || host === '127.0.0.1';
        const devFlag = localStorage.getItem('devMode') === 'true';
        return isLocalHost || devFlag;
    }

    // 应用开发环境登录跳过
    applyDevLoginBypass() {
        try {
            if (this.useSupabase) return; // 使用Supabase时禁用本地跳过
            const devSkip = localStorage.getItem('devSkipLogin') === 'true';
            if (!this.isDevEnvironment() || !devSkip) return;

            // 若当前未登录，则创建开发环境用户并持久化
            const existing = this.getCurrentUser();
            if (!existing) {
                this.currentUser = {
                    id: 'dev',
                    username: 'dev',
                    email: 'dev@example.com',
                    loginTime: new Date().toISOString()
                };
                localStorage.setItem('currentUser', JSON.stringify(this.currentUser));

                // 可选：确保存在一个开发用户条目，避免部分依赖用户列表的逻辑报错
                const hasDevUser = this.users.find(u => u.id === 'dev');
                if (!hasDevUser) {
                    this.users.push({
                        id: 'dev',
                        username: 'dev',
                        email: 'dev@example.com',
                        password: this.hashPassword('dev'),
                        createdAt: new Date().toISOString()
                    });
                    localStorage.setItem('users', JSON.stringify(this.users));
                }
            }
        } catch (e) {
            // 忽略开发跳过中的异常，避免影响正常流程
        }
    }


    // 访问控制检查
    async checkAccess() {
        const currentPage = window.location.pathname.split('/').pop();
        const isAuthPage = ['login.html', 'register.html'].includes(currentPage);
        
        if (this.useSupabase) {
            try {
                const { data: { user } } = await this.supabase.auth.getUser();
                if (user) {
                    this.currentUser = {
                        id: user.id,
                        username: (user.user_metadata && (user.user_metadata.username || user.user_metadata.name)) || user.email,
                        email: user.email,
                        loginTime: new Date().toISOString()
                    };
                    // 会话到期检查（一周有效期）
                    const ok = await this.enforceSessionOrLogout(user.id);
                    if (!ok) return;
                    // 已登录用户不应停留在认证页面
                    if (isAuthPage) {
                        window.location.href = 'index.html';
                        return;
                    }
                } else {
                    this.currentUser = null;
                    // 未登录用户仅允许访问认证页面
                    if (!isAuthPage) {
                        window.location.href = 'login.html';
                        return;
                    }
                }
            } catch (e) {
                // 发生错误时，保守处理为未登录
                if (!isAuthPage) {
                    window.location.href = 'login.html';
                    return;
                }
            }
            return;
        }

        // 本地存储模式
        // 已登录用户不应停留在认证页面
        if (this.currentUser && isAuthPage) {
            window.location.href = 'index.html';
            return;
        }
        // 未登录用户仅允许访问认证页面
        if (!this.currentUser && !isAuthPage) {
            window.location.href = 'login.html';
            return;
        }
    }

    // 绑定事件监听器
    bindEvents() {
        // 登录表单
        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        }

        // 注册表单
        const registerForm = document.getElementById('registerForm');
        if (registerForm) {
            registerForm.addEventListener('submit', (e) => this.handleRegister(e));
        }

        // 忘记密码表单
        const forgotPasswordForm = document.getElementById('forgotPasswordForm');
        if (forgotPasswordForm) {
            forgotPasswordForm.addEventListener('submit', (e) => this.handleForgotPassword(e));
        }

        // 密码强度实时检查
        const registerPassword = document.getElementById('registerPassword');
        if (registerPassword) {
            registerPassword.addEventListener('input', (e) => this.checkPasswordStrength(e.target.value));
        }

        // 确认密码检查
        const confirmPassword = document.getElementById('confirmPassword');
        if (confirmPassword) {
            confirmPassword.addEventListener('input', (e) => this.checkPasswordMatch());
        }

        // 用户名实时验证
        const registerUsername = document.getElementById('registerUsername');
        if (registerUsername) {
            registerUsername.addEventListener('blur', (e) => this.validateUsername(e.target.value));
        }

        // 邮箱实时验证
        const registerEmail = document.getElementById('registerEmail');
        if (registerEmail) {
            registerEmail.addEventListener('blur', (e) => this.validateEmail(e.target.value));
        }
    }

    // 处理登录
    async handleLogin(e) {
        e.preventDefault();
        
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;
        const rememberMe = document.getElementById('rememberMe').checked;

        // 清除之前的错误信息
        this.clearErrors();

        // 验证输入
        if (!email || !password) {
            this.showError('请填写所有必填字段');
            return;
        }

        // 显示加载状态
        this.showLoading(true);

        try {
            if (this.useSupabase) {
                const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
                if (error) {
                    this.showError('用户名/邮箱或密码错误');
                    return;
                }

                const user = data.user;
                this.currentUser = {
                    id: user.id,
                    username: (user.user_metadata && (user.user_metadata.username || user.user_metadata.name)) || user.email,
                    email: user.email,
                    loginTime: new Date().toISOString()
                };

                // 仅用于显示的持久化（Supabase自身已持有会话）
                if (rememberMe) {
                    localStorage.setItem('currentUser', JSON.stringify(this.currentUser));
                } else {
                    sessionStorage.setItem('currentUser', JSON.stringify(this.currentUser));
                }

                // 设置一周会话Cookie（登录）
                this.setSessionCookie(this.currentUser);
                // Supabase 会话记录：一周有效期
                await this.startSession(user.id);
                this.showSuccess('登录成功！正在跳转...');
                setTimeout(() => { window.location.href = 'index.html'; }, 1000);
            } else {
                // 模拟网络延迟
                await this.delay(1000);
                // 本地模式
                const user = this.users.find(u => 
                    (u.email === email || u.username === email) && u.password === this.hashPassword(password)
                );
                if (!user) {
                    this.showError('用户名/邮箱或密码错误');
                    return;
                }
                this.currentUser = {
                    id: user.id,
                    username: user.username,
                    email: user.email,
                    loginTime: new Date().toISOString()
                };
                if (rememberMe) {
                    localStorage.setItem('currentUser', JSON.stringify(this.currentUser));
                } else {
                    sessionStorage.setItem('currentUser', JSON.stringify(this.currentUser));
                }
                // 设置一周会话Cookie（登录）
                this.setSessionCookie(this.currentUser);
                // 本地模式会话记录：一周有效期
                await this.startSession(this.currentUser.id);
                this.showSuccess('登录成功！正在跳转...');
                setTimeout(() => { window.location.href = 'index.html'; }, 1500);
            }
        } catch (error) {
            this.showError('登录失败，请稍后重试');
        } finally {
            this.showLoading(false);
        }
    }

    // 处理注册
    async handleRegister(e) {
        e.preventDefault();
        
        const username = document.getElementById('registerUsername').value.trim();
        const email = document.getElementById('registerEmail').value.trim();
        const password = document.getElementById('registerPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const agreeTerms = document.getElementById('agreeTerms').checked;

        // 清除之前的错误信息
        this.clearErrors();

        // 验证输入
        if (!this.validateRegistration(username, email, password, confirmPassword, agreeTerms)) {
            return;
        }

        // 显示加载状态
        this.showLoading(true);

        try {
            if (this.useSupabase) {
                const { data, error } = await this.supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        data: { username }
                    }
                });
                if (error) {
                    this.showError(error.message || '注册失败');
                    return;
                }

                // 可选：创建 profiles 行（需要你在Supabase中创建该表）
                try {
                    if (data && data.user) {
                        await this.supabase.from('profiles').insert({
                            id: data.user.id,
                            username,
                            email
                        });
                    }
                } catch (e) {
                    // 若表不存在或权限不足，忽略该错误
                    console.warn('创建profiles记录失败（可忽略）：', e);
                }

                // 设置一周会话Cookie（注册）
                this.setSessionCookie({ id: (data && data.user && data.user.id) || email, email, username });
                // 若开启邮箱验证，账户需要邮件确认后才能登录
                this.showSuccess('注册成功！请查收邮箱进行验证（如已启用）');
                setTimeout(() => { window.location.href = 'login.html'; }, 2000);
            } else {
                // 本地模式
                await this.delay(1500);
                const existingUser = this.users.find(u => u.email === email || u.username === username);
                if (existingUser) {
                    if (existingUser.email === email) {
                        this.showError('该邮箱已被注册');
                    } else {
                        this.showError('该用户名已被使用');
                    }
                    return;
                }
                const newUser = {
                    id: Date.now().toString(),
                    username,
                    email,
                    password: this.hashPassword(password),
                    createdAt: new Date().toISOString()
                };
                this.users.push(newUser);
                localStorage.setItem('users', JSON.stringify(this.users));
                // 设置一周会话Cookie（注册）
                this.setSessionCookie(newUser);
                this.showSuccess('注册成功！正在跳转到登录页面...');
                setTimeout(() => { window.location.href = 'login.html'; }, 2000);
            }
        } catch (error) {
            this.showError('注册失败，请稍后重试');
        } finally {
            this.showLoading(false);
        }
    }

    // 处理忘记密码
    async handleForgotPassword(e) {
        e.preventDefault();
        
        const email = document.getElementById('resetEmail').value.trim();
        
        if (!email) {
            this.showError('请输入邮箱地址');
            return;
        }

        if (!this.isValidEmail(email)) {
            this.showError('请输入有效的邮箱地址');
            return;
        }

        this.showLoading(true);

        try {
            if (this.useSupabase) {
                const { error } = await this.supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: window.location.origin + '/login.html'
                });
                if (error) {
                    this.showError(error.message || '发送失败，请稍后重试');
                } else {
                    this.showSuccess('重置链接已发送到您的邮箱，请查收');
                }
                this.closeForgotPassword();
            } else {
                // 本地模式模拟
                await this.delay(2000);
                const user = this.users.find(u => u.email === email);
                if (user) {
                    this.showSuccess('重置链接已发送到您的邮箱，请查收');
                } else {
                    this.showError('该邮箱未注册');
                }
                this.closeForgotPassword();
            }
        } catch (error) {
            this.showError('发送失败，请稍后重试');
        } finally {
            this.showLoading(false);
        }
    }

    // 验证注册信息
    validateRegistration(username, email, password, confirmPassword, agreeTerms) {
        let isValid = true;

        // 验证用户名
        if (!username) {
            this.showFieldError('usernameError', '请输入用户名');
            isValid = false;
        } else if (username.length < 3 || username.length > 20) {
            this.showFieldError('usernameError', '用户名长度应为3-20个字符');
            isValid = false;
        } else if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(username)) {
            this.showFieldError('usernameError', '用户名只能包含字母、数字、下划线和中文');
            isValid = false;
        }

        // 验证邮箱
        if (!email) {
            this.showFieldError('emailError', '请输入邮箱地址');
            isValid = false;
        } else if (!this.isValidEmail(email)) {
            this.showFieldError('emailError', '请输入有效的邮箱地址');
            isValid = false;
        }

        // 验证密码
        if (!password) {
            this.showFieldError('passwordError', '请输入密码');
            isValid = false;
        } else if (!this.isStrongPassword(password)) {
            this.showFieldError('passwordError', '密码不符合安全要求');
            isValid = false;
        }

        // 验证确认密码
        if (!confirmPassword) {
            this.showFieldError('confirmPasswordError', '请确认密码');
            isValid = false;
        } else if (password !== confirmPassword) {
            this.showFieldError('confirmPasswordError', '两次输入的密码不一致');
            isValid = false;
        }

        // 验证协议同意
        if (!agreeTerms) {
            this.showError('请阅读并同意用户协议和隐私政策');
            isValid = false;
        }

        return isValid;
    }

    // 验证用户名
    validateUsername(username) {
        const errorElement = document.getElementById('usernameError');
        
        if (!username) {
            this.showFieldError('usernameError', '请输入用户名');
            return false;
        }
        
        if (username.length < 3 || username.length > 20) {
            this.showFieldError('usernameError', '用户名长度应为3-20个字符');
            return false;
        }
        
        if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(username)) {
            this.showFieldError('usernameError', '用户名只能包含字母、数字、下划线和中文');
            return false;
        }

        if (!this.useSupabase) {
            // 检查用户名是否已存在（本地模式）
            const existingUser = this.users.find(u => u.username === username);
            if (existingUser) {
                this.showFieldError('usernameError', '该用户名已被使用');
                return false;
            }
        }

        this.hideFieldError('usernameError');
        return true;
    }

    // 验证邮箱
    validateEmail(email) {
        if (!email) {
            this.showFieldError('emailError', '请输入邮箱地址');
            return false;
        }
        
        if (!this.isValidEmail(email)) {
            this.showFieldError('emailError', '请输入有效的邮箱地址');
            return false;
        }

        if (!this.useSupabase) {
            // 检查邮箱是否已存在（本地模式）
            const existingUser = this.users.find(u => u.email === email);
            if (existingUser) {
                this.showFieldError('emailError', '该邮箱已被注册');
                return false;
            }
        }

        this.hideFieldError('emailError');
        return true;
    }

    // 初始化密码强度检查
    initPasswordStrength() {
        const passwordInput = document.getElementById('registerPassword');
        if (passwordInput) {
            passwordInput.addEventListener('input', (e) => {
                this.checkPasswordStrength(e.target.value);
            });
        }
    }

    // 检查密码强度
    checkPasswordStrength(password) {
        const strengthFill = document.getElementById('strengthFill');
        const strengthText = document.getElementById('strengthText');
        const requirements = {
            length: document.getElementById('lengthReq'),
            uppercase: document.getElementById('uppercaseReq'),
            lowercase: document.getElementById('lowercaseReq'),
            number: document.getElementById('numberReq'),
            special: document.getElementById('specialReq')
        };

        if (!strengthFill || !strengthText || !requirements.length) return;

        // 检查各项要求
        const checks = {
            length: password.length >= 8,
            uppercase: /[A-Z]/.test(password),
            lowercase: /[a-z]/.test(password),
            number: /\d/.test(password),
            special: /[!@#$%^&*(),.?":{}|<>]/.test(password)
        };

        // 更新要求显示
        Object.keys(checks).forEach(key => {
            if (requirements[key]) {
                if (checks[key]) {
                    requirements[key].classList.add('met');
                } else {
                    requirements[key].classList.remove('met');
                }
            }
        });

        // 计算强度
        const score = Object.values(checks).filter(Boolean).length;
        let strength = 'weak';
        let strengthLabel = '弱';

        if (score >= 5) {
            strength = 'strong';
            strengthLabel = '强';
        } else if (score >= 4) {
            strength = 'good';
            strengthLabel = '良好';
        } else if (score >= 2) {
            strength = 'fair';
            strengthLabel = '一般';
        }

        // 更新强度显示
        strengthFill.className = `strength-fill ${strength}`;
        strengthText.textContent = `密码强度：${strengthLabel}`;
    }

    // 检查密码匹配
    checkPasswordMatch() {
        const password = document.getElementById('registerPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        
        if (confirmPassword && password !== confirmPassword) {
            this.showFieldError('confirmPasswordError', '两次输入的密码不一致');
            return false;
        } else {
            this.hideFieldError('confirmPasswordError');
            return true;
        }
    }

    // 检查密码是否足够强
    isStrongPassword(password) {
        return password.length >= 8 &&
               /[A-Z]/.test(password) &&
               /[a-z]/.test(password) &&
               /\d/.test(password) &&
               /[!@#$%^&*(),.?":{}|<>]/.test(password);
    }

    // 验证邮箱格式
    isValidEmail(email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    // 简单的密码哈希（实际项目中应使用更安全的方法）
    hashPassword(password) {
        // 这里使用简单的哈希，实际项目中应使用bcrypt等
        let hash = 0;
        for (let i = 0; i < password.length; i++) {
            const char = password.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // 转换为32位整数
        }
        return hash.toString();
    }

    // 显示错误信息
    showError(message) {
        this.showAlert(message, 'error');
    }

    // 显示成功信息
    showSuccess(message) {
        this.showAlert(message, 'success');
    }

    // 显示提示信息
    showAlert(message, type) {
        // 移除现有的提示
        const existingAlert = document.querySelector('.alert');
        if (existingAlert) {
            existingAlert.remove();
        }

        // 创建新的提示
        const alert = document.createElement('div');
        alert.className = `alert ${type}`;
        alert.innerHTML = `
            <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
            <span>${message}</span>
        `;

        // 插入到表单前面
        const form = document.querySelector('.auth-form');
        if (form) {
            form.parentNode.insertBefore(alert, form);
            
            // 显示动画
            setTimeout(() => alert.classList.add('show'), 100);
            
            // 自动隐藏
            setTimeout(() => {
                alert.classList.remove('show');
                setTimeout(() => alert.remove(), 300);
            }, 5000);
        }
    }

    // 显示字段错误
    showFieldError(fieldId, message) {
        const errorElement = document.getElementById(fieldId);
        if (errorElement) {
            errorElement.textContent = message;
            errorElement.classList.add('show');
        }
    }

    // 隐藏字段错误
    hideFieldError(fieldId) {
        const errorElement = document.getElementById(fieldId);
        if (errorElement) {
            errorElement.classList.remove('show');
        }
    }

    // 清除所有错误信息
    clearErrors() {
        const errorElements = document.querySelectorAll('.error-message');
        errorElements.forEach(element => {
            element.classList.remove('show');
        });

        const alerts = document.querySelectorAll('.alert');
        alerts.forEach(alert => alert.remove());
    }

    // 显示/隐藏加载状态
    showLoading(show) {
        const loadingOverlay = document.getElementById('loadingOverlay');
        if (loadingOverlay) {
            if (show) {
                loadingOverlay.classList.add('show');
            } else {
                loadingOverlay.classList.remove('show');
            }
        }
    }

    // 延迟函数
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // 设置一周会话 Cookie（注册/登录时）
    setSessionCookie(user) {
        try {
            const val = (user && (user.id || user.email || user.username)) || 'active';
            this.setCookie('session_user', val, 7);
        } catch(e) {}
    }

    // 设置 Cookie
    setCookie(name, value, days) {
        try {
            const maxAge = Math.max(1, Math.floor(days * 24 * 60 * 60));
            const secure = window.location.protocol === 'https:' ? '; Secure' : '';
            document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
        } catch(e) {}
    }

    // 清除 Cookie
    clearCookie(name) {
        try {
            const secure = window.location.protocol === 'https:' ? '; Secure' : '';
            document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
        } catch(e) {}
    }

    // 一周期会话管理（前端+Supabase记录）
    getSessionDurationMs() { return 7 * 24 * 60 * 60 * 1000; }
    getExpiryTimestampMs() { return Date.now() + this.getSessionDurationMs(); }

    async startSession(userId) {
        const expiresAt = new Date(this.getExpiryTimestampMs());
        const expiresAtIso = expiresAt.toISOString();
        try {
            if (this.useSupabase && userId) {
                await this.supabase.from('sessions').insert({ user_id: userId, expires_at: expiresAtIso });
            }
        } catch (e) {
            console.warn('插入会话记录失败（可忽略）：', e);
        } finally {
            try { localStorage.setItem('supabase_session_expires_at', String(expiresAt.getTime())); } catch(e) {}
        }
    }

    async getLatestSessionRecord(userId) {
        if (!this.useSupabase || !userId) return null;
        try {
            const { data, error } = await this.supabase
                .from('sessions')
                .select('expires_at')
                .eq('user_id', userId)
                .order('expires_at', { ascending: false })
                .limit(1);
            if (error) return null;
            if (data && data.length) return data[0];
        } catch(e) {}
        return null;
    }

    isExpiredTs(tsMs) {
        return !tsMs || Date.now() > Number(tsMs);
    }

    async enforceSessionOrLogout(userId) {
        let expiresMs = null;
        const record = await this.getLatestSessionRecord(userId);
        if (record && record.expires_at) {
            try { expiresMs = new Date(record.expires_at).getTime(); } catch(e) {}
        }
        if (!expiresMs) {
            try { expiresMs = Number(localStorage.getItem('supabase_session_expires_at') || '0'); } catch(e) { expiresMs = 0; }
        }
        if (this.isExpiredTs(expiresMs)) {
            try { if (this.useSupabase) await this.supabase.auth.signOut(); } catch(e) {}
            this.currentUser = null;
            localStorage.removeItem('currentUser');
            sessionStorage.removeItem('currentUser');
            try { localStorage.removeItem('supabase_session_expires_at'); } catch(e) {}
            window.location.href = 'login.html';
            return false;
        }
        return true;
    }

    // 登出
    async logout() {
        try {
            if (this.useSupabase) {
                await this.supabase.auth.signOut();
            }
        } catch(e) {}
        this.currentUser = null;
        localStorage.removeItem('currentUser');
        sessionStorage.removeItem('currentUser');
        // 清除会话Cookie
        this.clearCookie('session_user');
        window.location.href = 'login.html';
    }

    // 获取当前用户
    getCurrentUser() {
        if (this.useSupabase) {
            // 返回已缓存的当前用户（实时用户可通过 supabase.auth.getUser 获取）
            return this.currentUser;
        }
        // 本地模式
        const localUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
        const sessionUser = JSON.parse(sessionStorage.getItem('currentUser') || 'null');
        this.currentUser = localUser || sessionUser;
        return this.currentUser;
    }

    // 更新头部显示的用户信息
    renderHeaderUser() {
        try {
            const userInfo = document.getElementById('userInfo');
            const usernameSpan = document.getElementById('username');
            if (userInfo && usernameSpan && this.currentUser) {
                usernameSpan.textContent = this.currentUser.username || this.currentUser.email || '用户';
                userInfo.style.display = 'flex';
            }
        } catch(e) {}
    }
}

// 全局函数
function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    const button = input.nextElementSibling;
    const icon = button.querySelector('i');
    
    if (input.type === 'password') {
        input.type = 'text';
        icon.className = 'fas fa-eye-slash';
    } else {
        input.type = 'password';
        icon.className = 'fas fa-eye';
    }
}

function showForgotPassword() {
    const modal = document.getElementById('forgotPasswordModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

function closeForgotPassword() {
    const modal = document.getElementById('forgotPasswordModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

function showTerms() {
    const modal = document.getElementById('termsModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

function closeTerms() {
    const modal = document.getElementById('termsModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

function showPrivacy() {
    const modal = document.getElementById('privacyModal');
    if (modal) {
        modal.style.display = 'block';
    }
}

function closePrivacy() {
    const modal = document.getElementById('privacyModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// 点击模态框外部关闭
window.onclick = function(event) {
    const modals = document.querySelectorAll('.modal');
    modals.forEach(modal => {
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    });
}

// 初始化认证系统：等待 DOM 完成，确保 Supabase 模块已加载
document.addEventListener('DOMContentLoaded', () => {
    const authSystem = new AuthSystem();
    window.authSystem = authSystem;
});