# 媒体素材库

基于 Next.js + SQLite FTS5 的视频素材管理系统，支持全文搜索、分类浏览和标签管理。

## 功能特性

- **全文搜索**：基于 SQLite FTS5 的快速全文搜索
- **分类导航**：按年份、盘符分类浏览素材
- **标签管理**：自动提取标签，支持标签筛选
- **详情弹窗**：查看素材详细信息
- **快捷操作**：复制路径、打开文件夹

## 技术栈

- **前端**：Next.js 15 + React 19 + TypeScript
- **图标**：Lucide React
- **数据库**：SQLite + FTS5
- **样式**：CSS Variables（暗色主题）

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式
npm run dev

# 构建生产版本
npm run build

# 启动生产服务
npm start
```

访问 http://localhost:3000

## 键盘快捷键

| 快捷键 | 功能 |
|--------|------|
| `/` | 聚焦搜索框 |
| `Esc` | 关闭弹窗 |
| `Tab` | 在弹窗内切换焦点 |

## 项目结构

```
src/
├── app/
│   ├── api/          # API 路由
│   │   ├── assets/       # 搜索 API
│   │   ├── categories/   # 分类 API
│   │   ├── import/       # 导入 API
│   │   ├── open-folder/  # 打开文件夹 API
│   │   └── scan/         # 扫描 API
│   ├── globals.css    # 全局样式
│   ├── layout.tsx    # 根布局
│   └── page.tsx      # 主页面
└── lib/
    ├── db.ts         # 数据库初始化
    ├── parser.ts     # Markdown 解析
    ├── scanner.ts     # 扫描和搜索
    └── tags.ts       # 标签提取
```

## 数据导入

1. 点击「导入 md」按钮
2. 输入综合.md文件路径
3. 系统自动解析并导入数据

## License

Private - All rights reserved
