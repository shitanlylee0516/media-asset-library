# 媒体素材库设计文档

## 1. 背景与目标

**问题：** 现有综合.md 记录了大量视频素材的元数据（路径、画面内容描述），但只能人工查阅，无法快速搜索定位。

**目标：** 构建一个媒体素材库，实现：
- 快速搜索（文件名、画面内容、标签）
- 点击素材直接打开文件位置
- 用系统播放器预览
- 方便后期添加和维护素材数据

**数据规模：** 250TB+ 视频素材（N/S/T 网络盘阵），局域网多用户访问

---

## 2. 架构设计

### 2.1 整体架构

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Next.js Web   │───▶│  SQLite + FTS5  │───▶│   N/S/T 盘阵    │
│   素材库界面     │    │   元数据库       │    │  (250TB 视频)   │
└─────────────────┘    └─────────────────┘    └─────────────────┘
        │                                              │
        │  局域网访问                                   │ 文件路径
        ▼                                              ▼
┌─────────────────┐                           ┌─────────────────┐
│   团队成员 PC   │                           │  系统播放器      │
│   (浏览器)      │                           │  (PotPlayer等)   │
└─────────────────┘                           └─────────────────┘
```

### 2.2 技术选型

| 组件 | 选择 | 理由 |
|------|------|------|
| Web 框架 | Next.js 15 | 已有项目结构 |
| 数据库 | SQLite + FTS5 | 开发简单，未来可迁移 PostgreSQL |
| 搜索 | SQLite FTS5 全文索引 | 满足 250TB 元数据搜索需求 |
| 界面 | React + 自建 CSS | 轻量、专业风格 |

---

## 3. 数据库设计

### 3.1 表结构

```sql
-- 主素材表
CREATE TABLE assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filepath TEXT NOT NULL UNIQUE,      -- 完整路径，如 N:\2013制作项目\...
  filename TEXT NOT NULL,            -- 文件名
  disk TEXT NOT NULL,                -- 盘符 N/S/T
  year TEXT NOT NULL,                -- 年份 2013/2014/...
  project_name TEXT,                  -- 项目名称，如 "昆明宣传片"
  category TEXT,                      -- 分类，如 "航拍"、"延时"
  content_text TEXT,                  -- 画面内容原文
  tags TEXT,                          -- 提取的标签，逗号分隔
  file_size INTEGER,                 -- 文件大小（字节）
  file_ext TEXT,                      -- 扩展名 mp4/mov/jpg 等
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- FTS5 全文索引虚拟表
CREATE VIRTUAL TABLE assets_fts USING fts5(
  filename,
  content_text,
  tags,
  project_name,
  content='assets',
  content_rowid='id'
);

-- 触发器保持 FTS 索引同步
CREATE TRIGGER assets_ai AFTER INSERT ON assets BEGIN
  INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
  VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
END;

CREATE TRIGGER assets_ad AFTER DELETE ON assets BEGIN
  INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
  VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
END;

CREATE TRIGGER assets_au AFTER UPDATE ON assets BEGIN
  INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
  VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
  INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
  VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
END;

-- 索引
CREATE INDEX idx_year ON assets(year);
CREATE INDEX idx_disk ON assets(disk);
CREATE INDEX idx_project_name ON assets(project_name);
CREATE INDEX idx_tags ON assets(tags);
```

### 3.2 标签提取逻辑

从 `content_text`（画面内容原文）提取标签：

1. 按空格、逗号、换行分词
2. 过滤常见无意义词（的、和、是、在、等、以及单字）
3. 去重、保留长度 >= 2 的词
4. 存入 `tags` 字段，逗号分隔

示例：
```
原文: "翠湖海鸥 滇池日出海鸥 航拍"
标签: "翠湖,海鸥,滇池,日出,航拍"
```

---

## 4. 功能设计

### 4.1 核心功能

| 功能 | 描述 |
|------|------|
| **全文搜索** | FTS5 索引，支持文件名、画面内容、标签、项目名模糊搜索 |
| **分类导航** | 左侧栏：按年份/盘符/项目名 分组展示 |
| **标签筛选** | 点击标签快速筛选该标签下的所有素材 |
| **详情弹窗** | 点击素材弹出详情，显示所有信息 |
| **系统预览** | 双击或点击"预览"用系统默认播放器打开 |
| **复制路径** | 一键复制文件完整路径 |
| **打开文件夹** | 用系统文件管理器打开所在文件夹 |
| **手动添加/编辑** | 界面直接添加新素材、编辑标签 |
| **批量导入** | 导入综合.md 数据 |

### 4.2 用户操作流程

**搜索素材：**
1. 在搜索框输入关键词
2. 可选：选择年份、盘符进一步筛选
3. 点击搜索或按回车
4. 结果列表实时显示

**预览素材：**
1. 在结果列表点击素材行
2. 弹出详情弹窗
3. 点击"预览"或双击素材行
4. 系统播放器打开文件

**导入综合.md：**
1. 准备 md 文件（已在 `数据/综合.md`）
2. 运行导入脚本，解析 md 格式
3. 提取：路径、画面内容、盘符、年份
4. 自动提取标签
5. 写入数据库

### 4.3 数据流转

```
综合.md 文本
    │
    ▼
解析脚本 (import.ts)
├─ 识别年份（从分类标题或路径）
├─ 提取盘符（N/S/T，从路径）
├─ 提取项目名（从路径中间部分）
├─ 保留 content_text 原文
└─ 提取 tags 标签
    │
    ▼
SQLite FTS5 数据库
```

---

## 5. 界面设计

### 5.1 布局结构

```
┌─────────────────────────────────────────────────────────────────┐
│  🔍 搜索框...                              [年份▾] [盘符▾] [搜索] │
├──────────────┬──────────────────────────────────────────────────┤
│              │                                                  │
│  📁 分类      │  ┌─────────────────────────────────────────┐   │
│              │  │ 📄 filename.mp4                           │   │
│  ▼ 2013      │  │ N:\2013制作项目\昆明宣传片\...            │   │
│    📁 昆明宣传片│  └─────────────────────────────────────────┘   │
│    📁 南博会  │                                                  │
│  ▼ 2014      │  ┌─────────────────────────────────────────┐   │
│    📁 交警宣传片│  │ 📄 another_file.mov                   │   │
│  ▼ 2015      │  │ ...                                     │   │
│    ...       │  └─────────────────────────────────────────┘   │
│              │                                                  │
│  ──────────  │         共 1,234 条结果  第 1/62 页            │
│  🏷️ 标签云    │                                                  │
│  [海鸥]      │                                                  │
│  [滇池]      │                                                  │
│  [航拍]      │                                                  │
│              │                                                  │
├──────────────┴──────────────────────────────────────────────────┤
│  [添加素材] [导入 md] [导出数据]                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 5.2 详情弹窗

```
┌─────────────────────────────────────────────────────────────┐
│  素材详情                                            [×]    │
├─────────────────────────────────────────────────────────────┤
│  文件名: example_video.mp4                                  │
│  路径: N:\2013制作项目\昆明宣传片\素材\example.mp4         │
│  盘符: N  |  年份: 2013  |  大小: 2.3 GB                    │
│  扩展名: mp4  |  项目: 昆明宣传片                          │
│                                                             │
│  画面内容:                                                  │
│  翠湖海鸥 滇池日出海鸥 航拍                                │
│                                                             │
│  标签: [海鸥] [滇池] [日出] [航拍] [翠湖]                  │
│                                                             │
│  [预览]  [复制路径]  [打开文件夹]  [编辑标签]  [删除]       │
└─────────────────────────────────────────────────────────────┘
```

### 5.3 风格定义

- **整体风格**：专业工具风格，信息密度高，紧凑布局
- **主色调**：深灰背景 + 浅灰列表 + 蓝色高亮
- **字体**：系统默认等宽字体适合文件路径
- **交互**：即时响应，无加载等待感

---

## 6. md 文件格式约定

综合.md 使用以下格式：

```markdown
## 📁 分类：2013
"- **路径:** N:\2013制作项目\台宣传片\5D3
  - **画面内容:** 张伟拍 5d2 于振纲拍 
翠湖早晨海鸥
..."
```

**解析规则：**
1. `## 📁 分类：YYYY` 提取年份
2. `**路径:**` 提取盘符和完整路径
3. `**画面内容:**` 提取画面描述文本
4. 路径结构：`{盘符}:\YYYY制作项目\{项目名}\...`

---

## 7. 实施计划

### 阶段一：基础框架
- [ ] 数据库 FTS5 迁移
- [ ] API 路由全文搜索
- [ ] 基础搜索界面

### 阶段二：导入功能
- [ ] md 解析脚本
- [ ] 标签提取逻辑
- [ ] 批量导入功能

### 阶段三：完善功能
- [ ] 分类树导航
- [ ] 标签筛选
- [ ] 详情弹窗
- [ ] 系统播放器集成

---

## 8. 关键文件

| 文件 | 用途 |
|------|------|
| `src/lib/db.ts` | SQLite 连接和 FTS5 配置 |
| `src/app/api/assets/route.ts` | 素材搜索 API |
| `src/app/api/import/route.ts` | md 导入 API |
| `src/lib/parser.ts` | md 文件解析 |
| `src/lib/tags.ts` | 标签提取逻辑 |
| `src/app/page.tsx` | 主界面 |

---

## 9. 风险与备选

| 风险 | 应对 |
|------|------|
| SQLite 单文件瓶颈 | 未来迁移 PostgreSQL |
| 250TB 文件预览卡顿 | 仅记录路径，不存视频 |
| 多用户同时写入 | 未来加锁或迁移 PostgreSQL |
