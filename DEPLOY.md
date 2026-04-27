# 媒体素材库 - 部署指南

## 快速部署到新电脑

### 步骤 1：复制项目
把整个 `media-asset-library` 文件夹复制到新电脑

### 步骤 2：安装依赖并启动
双击运行 `deploy.bat`，或打开命令行运行：
```bash
deploy.bat
```

### 步骤 3：访问
- 本机访问：http://localhost:3000
- 局域网访问：http://192.168.x.x:3000（把 x.x 换成你电脑的 IP）

---

## 手动部署

```bash
# 1. 安装依赖
npm install

# 2. 构建
npm run build

# 3. 启动（开发模式）
npm run dev

# 或启动（生产模式）
npm start
```

---

## 数据导入

1. 打开应用
2. 点击右上角「导入 md」
3. 输入你的综合.md文件路径
4. 确认导入

---

## 开机自启动（可选）

```bash
npx pm2 startup
npx pm2 save
```

---

## 注意事项

- 数据库文件在 `data/assets.db`
- 每次修改 md 文件后，重新导入即可更新数据
- 「打开文件夹」功能仅在运行应用的电脑上有效
