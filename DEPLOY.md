# 拾光工作台 · 自有服务器实时同步部署指南

本项目已内置 **Express + WebSocket 实时同步后端（`server.ts`）**，支持手机与电脑直连您的个人服务器实现毫秒级双向同步、自动历史快照备份与 PWA 安装，**不依赖 Google 账号或海外网络**。

---

## 一、部署前准备

1. 一台 Linux 服务器（推荐 Ubuntu 22.04/24.04 或 Debian 12，1核1G 以上即可）。
2. 在项目根目录复制 `.env.example` 为 `.env`（可选，推荐配置强口令）：
   ```bash
   cp .env.example .env
   ```
   编辑 `.env` 设置个人同步口令（至少 8 位）与会话签名密钥：
   ```env
   SYNC_PASSPHRASE=请替换为你自己的强口令
   SESSION_SECRET=请替换为至少32位随机字符串
   PORT=3000
   DATA_DIR=./data
   ```
   > 提示：如果 `.env` 里暂未填写 `SYNC_PASSPHRASE`，首次打开网页进入「同步设置」可直接在线初始化口令（服务器会以加盐 `scrypt` 哈希保存并永久锁定初始化入口）。

---

## 二、部署方式（按服务器配置三选一）

### 方式 A：宝塔 Linux 面板部署（2核 1G 内存服务器最推荐，最省内存）

1G 内存服务器装 Docker 会占用较多内存，直接用宝塔内置 **Node 项目** 运行最轻快（常驻仅占约 70MB 内存）：

1. **开启 2G 虚拟内存（防构建内存不足）**
   - 在宝塔面板「软件商店」安装 **Linux工具箱** → 「Swap/虚拟内存」添加 `2048 MB`。
2. **安装 Node.js 22**
   - 宝塔面板左侧「网站」→「Node项目」→「Node版本管理器」→ 安装 **v22.x（需 ≥ 22.18）** 并设为命令行默认版本。
3. **上传项目代码并配置国内镜像**
   - 将本项目上传并解压到 `/www/wwwroot/shiguang`（或在终端 `git clone`）。
   - 在项目目录打开终端，配置淘宝镜像加速依赖安装并打包：
     ```bash
     cd /www/wwwroot/shiguang
     npm config set registry https://registry.npmmirror.com
     npm install --no-audit --no-fund
     NODE_OPTIONS="--max-old-space-size=768" npm run build
     ```
   - 创建 `.env` 文件并设置个人同步口令：
     ```bash
     cp .env.example .env
     # 编辑 .env，填写 SYNC_PASSPHRASE（至少 8 位）与 SESSION_SECRET（32 位随机字符）
     ```
4. **在宝塔面板添加 Node 项目**
   - 「网站」→「Node项目」→「添加Node项目」：
     - 项目目录：`/www/wwwroot/shiguang`
     - 启动选项：自定义启动命令，填写 `NODE_ENV=production node server.ts`
     - 项目端口：`3000`
     - Node 版本：选择刚才安装的 **v22.x**
     - 勾选「开机启动」并提交。
5. **放行端口（两处都要放行）**
   - **阿里云控制台** → 服务器「防火墙 / 安全组」放行 `3000`（如已备案域名走 Nginx 则放行 `80`、`443`）。
   - **宝塔面板** →「安全」放行对应端口。
   - 浏览器打开 `http://你的服务器IP:3000` 即可使用，并在「同步设置」输入口令开启实时同步。
   - 若绑定了已备案域名，在宝塔该 Node 项目里开启「外网映射」+「SSL 证书」，并在 Nginx 配置文件中按 `nginx.conf.example` 加上 `/ws/sync` 的 WebSocket 转发规则。

---

### 方式 B：Docker Compose 一键部署（推荐 2G 以上内存服务器）

确保服务器已安装 Docker 与 Docker Compose，在项目目录执行：

```bash
mkdir -p data/backups
docker compose up -d --build
```

查看运行状态与健康检查：
```bash
docker compose ps
curl http://127.0.0.1:3000/api/health
```

更新代码时只需重新执行：
```bash
docker compose up -d --build
```
（数据保存在宿主机的 `./data` 目录中，重建容器不会丢失数据。）

---

### 方式 C：命令行直接使用 Node.js 22+ 与 PM2 部署

需要 **Node.js >= 22.18**（内置原生运行 `server.ts`）：

```bash
npm config set registry https://registry.npmmirror.com
npm install
NODE_OPTIONS="--max-old-space-size=768" npm run build
NODE_ENV=production node server.ts
```

推荐使用 PM2 后台常驻并开机自启：
```bash
npm install -g pm2
NODE_ENV=production pm2 start server.ts --name shiguang-workbench --interpreter node
pm2 save
pm2 startup
```

---

## 三、域名、HTTPS 与 WebSocket 反向代理（推荐）

手机端将工作台安装到桌面（PWA）及安全传输均需要 HTTPS。

1. 参考项目中的 `nginx.conf.example` 配置 Nginx，将 `your-domain.com` 替换为你的域名。
2. 务必保留 `/ws/sync` 的 `Upgrade` / `Connection "upgrade"` 代理头，否则 WebSocket 实时同步无法建立。
3. 使用 Certbot 或宝塔面板申请免费 Let's Encrypt SSL 证书。
4. 在云服务器控制台安全组放行 **80 / 443** 端口（若暂不用域名，可临时放行 **3000** 端口通过 `http://服务器IP:3000` 测试）。

---

## 四、数据持久化与迁移

- **服务器数据路径**：
  - 主数据文件：`./data/workbench.json`
  - 自动历史快照：`./data/backups/*.json`（检测到数据量减少或每 30 分钟自动留存，最多保留 30 份，可在网页「同步设置」中一键恢复）
  - 认证哈希文件：`./data/auth.json`（仅在未配置 `SYNC_PASSPHRASE` 环境变量时生成）
- **迁移原有数据**：
  1. 在旧网页进入「同步设置」点击 **「导出 JSON 备份」**（或 **「复制备份文本」**）。
  2. 打开新服务器地址，在「同步设置」输入同步口令连接自有服务器。
  3. 使用默认的 **「合并导入 JSON」**（或「粘贴文本导入」），导入后会自动写入服务器并实时同步到所有在线设备。

---

## 五、给 Antigravity 的快速执行清单

如果直接交由 Antigravity 执行部署，可按以下顺序完成：
1. **检查内存与虚拟内存**：若服务器内存 ≤ 1GiB（如阿里云 2核1G 宝塔镜像），优先使用**方式 A（宝塔 Node 项目 / Node.js 22 直接运行，不装 Docker）**，并先确保存在至少 2GB Swap（避免 `vite build` 内存不足）。
2. **加速安装与构建**：国内服务器先设置 `npm config set registry https://registry.npmmirror.com`，安装依赖后使用 `NODE_OPTIONS="--max-old-space-size=768" npm run build` 打包（或本机打包好 `dist/` 后上传）。
3. **生成 `.env`**：写入强随机 `SYNC_PASSPHRASE`（至少 8 位）与 `SESSION_SECRET`（至少 32 位）并告知用户。
4. **启动并自检**：使用 `NODE_ENV=production node server.ts`（通过宝塔 Node 项目或 PM2 常驻），验证 `GET http://127.0.0.1:3000/api/health` 与 `GET http://127.0.0.1:3000/api/sync/status` 均返回 `{"ok":true,...}`。
5. **放行端口与代理**：提醒用户在阿里云防火墙和宝塔「安全」同时放行 `3000` 端口；若用户有已备案域名，则按 `nginx.conf.example` 配置 Nginx HTTPS 与 `/ws/sync` WebSocket 转发。

---

## 六、GitHub Actions 自动构建与免重启部署（最省心）

项目已内置 `.github/workflows/deploy-ecs.yml`。配置一次后，以后在 AI Studio 同步到 GitHub 就会**自动在云端打包并推送到你的服务器**（完全不占用小服务器内存，且仅改前端时不重启服务）：

1. 打开你的 GitHub 仓库 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**。
2. 添加以下密钥：
   - `SERVER_HOST`：服务器公网 IP（例如 `123.56.158.86`）
   - `SERVER_USER`：SSH 用户名（例如 `admin`）
   - `SERVER_PASSWORD`：SSH 登录密码（或改填 `SERVER_SSH_KEY` 放私钥，二选一即可）
   - `SERVER_PATH`（可选）：项目绝对路径（如 `/home/admin/shiguang` 或 `/www/wwwroot/shiguang`，不填时会自动检测）
   - `SERVER_RESTART_CMD`（可选）：后端改动时的重启命令（使用 PM2 时会自动重启；若是 systemd 或宝塔可自定义）
3. 配置完成后，每次推代码都会自动构建并热替换 `dist/`，几十秒后直接刷新网页即可看到最新版。

