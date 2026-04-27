# 媒体素材库 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a media asset library with full-text search (FTS5), md file import, tag extraction, and a professional UI for browsing 250TB+ video assets on N/S/T network drives.

**Architecture:** Next.js 15 + SQLite + FTS5. The existing codebase has basic LIKE search - this plan migrates to FTS5 full-text search, adds md import with tag extraction, and rebuilds the UI with category tree, detail modal, and system player integration.

**Tech Stack:** Next.js 15, React 19, SQLite + FTS5, better-sqlite3

---

## File Structure

```
src/
├── lib/
│   ├── db.ts              # Modify: Add FTS5 tables and triggers
│   ├── scanner.ts         # Modify: Replace LIKE with FTS5 search
│   ├── parser.ts          # Create: md file parser for 综合.md
│   └── tags.ts            # Create: tag extraction logic
├── app/
│   ├── page.tsx           # Modify: Complete UI rebuild
│   ├── globals.css        # Modify: Professional tool style
│   └── api/
│       ├── assets/route.ts    # Modify: FTS5 search API
│       ├── import/route.ts    # Create: md import API
│       └── categories/route.ts # Create: category tree API
```

---

## Task 1: Database FTS5 Migration

**Files:**
- Modify: `src/lib/db.ts:14-34`

- [ ] **Step 1: Update db.ts schema**

Replace the existing `db.exec()` block in `src/lib/db.ts` with the following:

```typescript
db.exec(`
  -- 主素材表
  CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filepath TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    disk TEXT NOT NULL,
    year TEXT NOT NULL,
    project_name TEXT,
    category TEXT,
    content_text TEXT,
    tags TEXT,
    file_size INTEGER,
    file_ext TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- FTS5 全文索引虚拟表
  CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
    filename,
    content_text,
    tags,
    project_name,
    content='assets',
    content_rowid='id'
  );

  -- 触发器保持 FTS 索引同步
  CREATE TRIGGER IF NOT EXISTS assets_ai AFTER INSERT ON assets BEGIN
    INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
    VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
  END;

  CREATE TRIGGER IF NOT EXISTS assets_ad AFTER DELETE ON assets BEGIN
    INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
    VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
  END;

  CREATE TRIGGER IF NOT EXISTS assets_au AFTER UPDATE ON assets BEGIN
    INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
    VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
    INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
    VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
  END;

  -- 索引
  CREATE INDEX IF NOT EXISTS idx_year ON assets(year);
  CREATE INDEX IF NOT EXISTS idx_disk ON assets(disk);
  CREATE INDEX IF NOT EXISTS idx_project_name ON assets(project_name);
`);
```

- [ ] **Step 2: Verify database changes**

Run: `npm run dev` and check browser console for errors. The database should auto-migrate on next start since we use `CREATE TABLE IF NOT EXISTS`.

---

## Task 2: Tag Extraction Logic

**Files:**
- Create: `src/lib/tags.ts`

- [ ] **Step 1: Create tag extraction module**

Create `src/lib/tags.ts`:

```typescript
// 无意义词过滤列表
const STOPWORDS = new Set([
  '的', '和', '是', '在', '有', '了', '与', '或', '等', '以', '及',
  '于', '从', '到', '把', '被', '让', '给', '向', '对', '为', '而',
  '上', '下', '中', '内', '外', '前', '后', '里', '间', '个', '之',
  '又', '也', '都', '很', '要', '会', '能', '可', '将', '进行',
  '并', '不', '这', '那', '哪', '谁', '什么', '怎么', '如何'
]);

/**
 * 从画面内容原文提取标签
 */
export function extractTags(contentText: string): string {
  if (!contentText) return '';
  
  // 按空格、逗号、换行分词
  const words = contentText
    .split(/[\s,，\n]+/)
    .map(w => w.trim().toLowerCase())
    .filter(w => w.length >= 2 && !STOPWORDS.has(w));
  
  // 去重，保持顺序
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    if (!seen.has(word)) {
      seen.add(word);
      unique.push(word);
    }
  }
  
  return unique.join(',');
}

/**
 * 从标签字符串获取标签数组
 */
export function getTagsArray(tags: string | null): string[] {
  if (!tags) return [];
  return tags.split(',').filter(t => t.trim().length > 0);
}
```

---

## Task 3: MD File Parser

**Files:**
- Create: `src/lib/parser.ts`

- [ ] **Step 1: Create md parser module**

Create `src/lib/parser.ts`:

```typescript
import { extractTags } from './tags';

export interface ParsedAsset {
  filepath: string;
  filename: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
}

/**
 * 解析综合.md 文件内容
 */
export function parseMarkdown(content: string): ParsedAsset[] {
  const assets: ParsedAsset[] = [];
  const lines = content.split('\n');
  
  let currentYear = '';
  let currentProject = '';
  
  for (const line of lines) {
    // 匹配年份分类: ## 📁 分类：2013
    const yearMatch = line.match(/##\s*📁\s*分类：(\d{4})/);
    if (yearMatch) {
      currentYear = yearMatch[1];
      continue;
    }
    
    // 匹配素材块: "- **路径:** N:\xxx\n  - **画面内容:** xxx\n..."
    const pathMatch = line.match(/^\"-\s*\*\*路径\*\*:\s*([A-Z]:\\[^\"\n]+)/);
    if (pathMatch) {
      const filepath = pathMatch[1].trim();
      const nextLineIndex = lines.indexOf(line) + 1;
      const nextLine = lines[nextLineIndex] || '';
      
      // 提取画面内容（可能是多行）
      let contentText = '';
      const contentMatch = nextLine.match(/\*\*画面内容\*\*:\s*([\s\S]*?)(?=^\"|^$)/m);
      if (contentMatch) {
        contentText = contentMatch[1].replace(/^[\s\-]+/gm, '').trim();
      }
      
      // 从路径提取盘符和文件名
      const diskMatch = filepath.match(/^([NST]):/i);
      const disk = diskMatch ? diskMatch[1].toUpperCase() : '';
      const filename = filepath.split(/[\\/]/).pop() || '';
      
      // 从路径提取项目名（第二级目录）
      const parts = filepath.split(/[\\/]/);
      project_name = parts.length >= 2 ? parts[1].replace(/\d{4}制作项目/, '') : '';
      
      const tags = extractTags(contentText);
      
      assets.push({
        filepath,
        filename,
        disk,
        year: currentYear,
        project_name,
        category: '',
        content_text: contentText,
        tags,
      });
    }
  }
  
  return assets;
}
```

---

## Task 4: Scanner Module FTS5 Search

**Files:**
- Modify: `src/lib/scanner.ts`

- [ ] **Step 1: Replace getAssets function with FTS5 search**

Replace the existing `getAssets` function in `src/lib/scanner.ts` (lines 113-155) with:

```typescript
export function getAssets(
  keyword: string = "",
  year: string = "",
  disk: string = "",
  page: number = 1,
  pageSize: number = 50
) {
  let assets: AssetFile[];
  let total: number;

  if (keyword && keyword.trim()) {
    // FTS5 全文搜索
    const ftsQuery = keyword.split(/\s+/).map(t => `"${t}"*`).join(' ');
    
    let sql = `
      SELECT a.* FROM assets a
      INNER JOIN assets_fts f ON a.id = f.rowid
      WHERE assets_fts MATCH @keyword
    `;
    const params: Record<string, string> = { keyword: ftsQuery };

    if (year) {
      sql += " AND a.year = @year";
      params.year = year;
    }
    if (disk) {
      sql += " AND a.disk = @disk";
      params.disk = disk;
    }

    const countSql = `SELECT COUNT(*) as count FROM (${sql})`;
    const countResult = db.prepare(countSql).get(params) as { count: number };
    total = countResult.count;

    sql += " ORDER BY rank LIMIT @limit OFFSET @offset";
    params.limit = pageSize.toString();
    params.offset = ((page - 1) * pageSize).toString();

    assets = db.prepare(sql).all(params) as AssetFile[];
  } else {
    // 普通查询
    let sql = "SELECT * FROM assets WHERE 1=1";
    const params: Record<string, string> = {};

    if (year) {
      sql += " AND year = @year";
      params.year = year;
    }
    if (disk) {
      sql += " AND disk = @disk";
      params.disk = disk;
    }

    const countResult = db.prepare(`SELECT COUNT(*) as count FROM (${sql})`).get(params) as { count: number };
    total = countResult.count;

    sql += " ORDER BY updated_at DESC LIMIT @limit OFFSET @offset";
    params.limit = pageSize.toString();
    params.offset = ((page - 1) * pageSize).toString();

    assets = db.prepare(sql).all(params) as AssetFile[];
  }

  return {
    assets,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}
```

- [ ] **Step 2: Add importAssets function**

Add to `src/lib/scanner.ts` (after `updateKeywords`):

```typescript
import { ParsedAsset } from './parser';

export function importAssets(assets: ParsedAsset[]): number {
  const insertStmt = db.prepare(`
    INSERT OR REPLACE INTO assets
    (filepath, filename, disk, year, project_name, category, content_text, tags, file_size, file_ext)
    VALUES (@filepath, @filename, @disk, @year, @project_name, @category, @content_text, @tags, 0, @file_ext)
  `);

  let totalInserted = 0;

  const insertMany = db.transaction((items: ParsedAsset[]) => {
    for (const asset of items) {
      const file_ext = asset.filename.split('.').pop()?.toLowerCase() || '';
      insertStmt.run({ ...asset, file_ext });
      totalInserted++;
    }
  });

  insertMany(assets);
  return totalInserted;
}

export function getCategories() {
  const byYear = db.prepare(`
    SELECT year, COUNT(*) as count FROM assets GROUP BY year ORDER BY year DESC
  `).all() as { year: string; count: number }[];

  const byProject = db.prepare(`
    SELECT project_name, year, COUNT(*) as count FROM assets GROUP BY project_name ORDER BY count DESC
  `).all() as { project_name: string; year: string; count: number }[];

  const byDisk = db.prepare(`
    SELECT disk, COUNT(*) as count FROM assets GROUP BY disk
  `).all() as { disk: string; count: number }[];

  const popularTags = db.prepare(`
    SELECT tags FROM assets WHERE tags IS NOT NULL AND tags != ''
  `).all() as { tags: string }[];

  // 统计标签频率
  const tagCounts: Record<string, number> = {};
  for (const row of popularTags) {
    const tags = row.tags.split(',');
    for (const tag of tags) {
      const t = tag.trim();
      if (t) tagCounts[t] = (tagCounts[t] || 0) + 1;
    }
  }

  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([tag, count]) => ({ tag, count }));

  return { byYear, byProject, byDisk, topTags };
}
```

- [ ] **Step 3: Update AssetFile interface**

Replace the `AssetFile` interface in `src/lib/scanner.ts` (lines 5-14) with:

```typescript
interface AssetFile {
  id: number;
  filename: string;
  filepath: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
  file_size: number;
  file_ext: string;
  created_at: string;
  updated_at: string;
}
```

---

## Task 5: Import API Route

**Files:**
- Create: `src/app/api/import/route.ts`

- [ ] **Step 1: Create import API route**

Create `src/app/api/import/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { parseMarkdown } from "@/lib/parser";
import { importAssets } from "@/lib/scanner";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { filepath } = body;

    if (!filepath) {
      return NextResponse.json(
        { error: "Missing filepath" },
        { status: 400 }
      );
    }

    // 读取 md 文件
    const content = await readFile(filepath, "utf-8");
    const assets = parseMarkdown(content);
    const count = importAssets(assets);

    return NextResponse.json({
      success: true,
      imported: count,
    });
  } catch (error) {
    console.error("Import error:", error);
    return NextResponse.json(
      { error: "Failed to import" },
      { status: 500 }
    );
  }
}
```

---

## Task 6: Categories API Route

**Files:**
- Create: `src/app/api/categories/route.ts`

- [ ] **Step 1: Create categories API route**

Create `src/app/api/categories/route.ts`:

```typescript
import { NextResponse } from "next/server";
import { getCategories } from "@/lib/scanner";

export async function GET() {
  try {
    const categories = getCategories();
    return NextResponse.json(categories);
  } catch (error) {
    console.error("Categories error:", error);
    return NextResponse.json(
      { error: "Failed to get categories" },
      { status: 500 }
    );
  }
}
```

---

## Task 7: Complete UI Rebuild

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/globals.css`

- [ ] **Step 1: Replace page.tsx with new UI**

Replace the entire content of `src/app/page.tsx` with:

```typescript
"use client";

import { useState, useEffect, useCallback } from "react";

interface Asset {
  id: number;
  filename: string;
  filepath: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
  file_size: number;
  file_ext: string;
  created_at: string;
  updated_at: string;
}

interface SearchResult {
  assets: Asset[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface Categories {
  byYear: { year: string; count: number }[];
  byProject: { project_name: string; year: string; count: number }[];
  byDisk: { disk: string; count: number }[];
  topTags: { tag: string; count: number }[];
}

function formatSize(bytes: number): string {
  if (bytes === 0) return "-";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "-";
  return new Date(dateStr).toLocaleDateString("zh-CN");
}

export default function Home() {
  const [keyword, setKeyword] = useState("");
  const [year, setYear] = useState("");
  const [disk, setDisk] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Categories | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"year" | "project" | "disk">("year");
  const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  const search = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (keyword) params.set("keyword", keyword);
        if (year) params.set("year", year);
        if (disk) params.set("disk", disk);
        params.set("page", page.toString());

        const res = await fetch(`/api/assets?${params.toString()}`);
        const data = await res.json();
        setResult(data);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    },
    [keyword, year, disk]
  );

  useEffect(() => {
    search();
    fetch("/api/categories")
      .then((res) => res.json())
      .then(setCategories)
      .catch(console.error);
  }, [search]);

  const handleImport = async () => {
    const mdPath = prompt("请输入综合.md文件路径:", "e:\\VSCode_vault\\media-asset-library\\数据\\综合.md");
    if (!mdPath) return;

    setImporting(true);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filepath: mdPath }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`导入成功，共 ${data.imported} 条`);
        search();
        fetch("/api/categories").then((res) => res.json()).then(setCategories);
      } else {
        alert("导入失败: " + data.error);
      }
    } catch (e) {
      alert("导入失败");
    } finally {
      setImporting(false);
    }
  };

  const handleCopyPath = (filepath: string) => {
    navigator.clipboard.writeText(filepath);
  };

  const handleOpenFolder = (filepath: string) => {
    const folder = filepath.substring(0, filepath.lastIndexOf("\\"));
    window.open(`file:///${folder}`);
  };

  const handlePreview = (asset: Asset) => {
    window.open(`file:///${asset.filepath.replace(/\\/g, "/")}`);
  };

  const openDetail = (asset: Asset) => {
    setSelectedAsset(asset);
    setShowModal(true);
  };

  const toggleYear = (y: string) => {
    const newSet = new Set(expandedYears);
    if (newSet.has(y)) newSet.delete(y);
    else newSet.add(y);
    setExpandedYears(newSet);
  };

  const getTagsArray = (tags: string | null): string[] => {
    if (!tags) return [];
    return tags.split(",").filter((t) => t.trim());
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="header-left">
          <h1>媒体素材库</h1>
        </div>
        <div className="header-right">
          <button
            className="btn btn-secondary"
            onClick={handleImport}
            disabled={importing}
          >
            {importing ? "导入中..." : "导入 md"}
          </button>
        </div>
      </header>

      <div className="main-layout">
        {/* Sidebar */}
        <aside className="sidebar">
          {/* Search */}
          <div className="search-section">
            <input
              type="text"
              className="search-input"
              placeholder="搜索素材..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search()}
            />
            <div className="filter-row">
              <select
                className="filter-select"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              >
                <option value="">全部年份</option>
                {categories?.byYear.map((y) => (
                  <option key={y.year} value={y.year}>
                    {y.year} ({y.count})
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={disk}
                onChange={(e) => setDisk(e.target.value)}
              >
                <option value="">全部盘</option>
                {categories?.byDisk.map((d) => (
                  <option key={d.disk} value={d.disk}>
                    {d.disk}盘 ({d.count})
                  </option>
                ))}
              </select>
            </div>
            <button className="btn btn-primary full-width" onClick={() => search()}>
              搜索
            </button>
          </div>

          {/* Category Tabs */}
          <div className="category-tabs">
            <button
              className={`tab-btn ${activeTab === "year" ? "active" : ""}`}
              onClick={() => setActiveTab("year")}
            >
              年份
            </button>
            <button
              className={`tab-btn ${activeTab === "project" ? "active" : ""}`}
              onClick={() => setActiveTab("project")}
            >
              项目
            </button>
            <button
              className={`tab-btn ${activeTab === "disk" ? "active" : ""}`}
              onClick={() => setActiveTab("disk")}
            >
              盘符
            </button>
          </div>

          {/* Category List */}
          <div className="category-list">
            {activeTab === "year" &&
              categories?.byYear.map((y) => (
                <div key={y.year} className="category-item">
                  <div
                    className="category-header"
                    onClick={() => {
                      toggleYear(y.year);
                      setYear(expandedYears.has(y.year) ? "" : y.year);
                    }}
                  >
                    <span className="folder-icon">
                      {expandedYears.has(y.year) ? "📂" : "📁"}
                    </span>
                    <span className="category-name">{y.year}</span>
                    <span className="category-count">{y.count}</span>
                  </div>
                </div>
              ))}
            {activeTab === "project" && (
              <div className="project-list">
                {categories?.byProject.slice(0, 50).map((p) => (
                  <div
                    key={p.project_name}
                    className="category-item project-item"
                    onClick={() => setYear(p.year)}
                  >
                    <span className="folder-icon">📁</span>
                    <span className="category-name">{p.project_name}</span>
                    <span className="category-count">{p.count}</span>
                  </div>
                ))}
              </div>
            )}
            {activeTab === "disk" &&
              categories?.byDisk.map((d) => (
                <div
                  key={d.disk}
                  className="category-item"
                  onClick={() => setDisk(d.disk)}
                >
                  <span className="folder-icon">💾</span>
                  <span className="category-name">{d.disk}盘</span>
                  <span className="category-count">{d.count}</span>
                </div>
              ))}
          </div>

          {/* Tag Cloud */}
          <div className="tag-section">
            <div className="section-title">热门标签</div>
            <div className="tag-cloud">
              {categories?.topTags.slice(0, 30).map((t) => (
                <span
                  key={t.tag}
                  className="tag"
                  onClick={() => {
                    setKeyword(t.tag);
                    search();
                  }}
                >
                  {t.tag}
                </span>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="content">
          <div className="toolbar">
            <span className="stats">
              {result && `共 ${result.total} 条结果`}
              {result && `，第 ${result.page}/${result.totalPages} 页`}
            </span>
          </div>

          {loading ? (
            <div className="loading">加载中...</div>
          ) : result && result.assets.length > 0 ? (
            <>
              <div className="results">
                {result.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="asset-item"
                    onClick={() => openDetail(asset)}
                    onDoubleClick={() => handlePreview(asset)}
                  >
                    <div className="asset-icon">🎬</div>
                    <div className="asset-info">
                      <div className="asset-name">{asset.filename}</div>
                      <div className="asset-path">{asset.filepath}</div>
                      {asset.content_text && (
                        <div className="asset-content">{asset.content_text}</div>
                      )}
                      <div className="asset-meta">
                        <span className="meta-badge">{asset.disk}盘</span>
                        <span className="meta-badge">{asset.year}</span>
                        {asset.tags &&
                          getTagsArray(asset.tags)
                            .slice(0, 5)
                            .map((tag) => (
                              <span key={tag} className="meta-tag">
                                {tag}
                              </span>
                            ))}
                      </div>
                    </div>
                    <div className="asset-actions">
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreview(asset);
                        }}
                        title="预览"
                      >
                        ▶
                      </button>
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyPath(asset.filepath);
                        }}
                        title="复制路径"
                      >
                        📋
                      </button>
                      <button
                        className="icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenFolder(asset.filepath);
                        }}
                        title="打开文件夹"
                      >
                        📂
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pagination">
                <button
                  className="page-btn"
                  disabled={result.page <= 1}
                  onClick={() => search(result.page - 1)}
                >
                  上一页
                </button>
                <span className="page-info">
                  {result.page} / {result.totalPages}
                </span>
                <button
                  className="page-btn"
                  disabled={result.page >= result.totalPages}
                  onClick={() => search(result.page + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <p>暂无数据</p>
              <p className="hint">点击上方"导入 md"导入综合.md文件</p>
            </div>
          )}
        </main>
      </div>

      {/* Detail Modal */}
      {showModal && selectedAsset && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>素材详情</h2>
              <button className="close-btn" onClick={() => setShowModal(false)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <label>文件名:</label>
                <span>{selectedAsset.filename}</span>
              </div>
              <div className="detail-row">
                <label>路径:</label>
                <span className="filepath">{selectedAsset.filepath}</span>
              </div>
              <div className="detail-row">
                <label>盘符:</label>
                <span>{selectedAsset.disk}盘</span>
              </div>
              <div className="detail-row">
                <label>年份:</label>
                <span>{selectedAsset.year}</span>
              </div>
              <div className="detail-row">
                <label>项目:</label>
                <span>{selectedAsset.project_name || "-"}</span>
              </div>
              <div className="detail-row">
                <label>画面内容:</label>
                <span className="content-text">
                  {selectedAsset.content_text || "-"}
                </span>
              </div>
              <div className="detail-row">
                <label>标签:</label>
                <div className="tags-list">
                  {getTagsArray(selectedAsset.tags).map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={() => handlePreview(selectedAsset)}
              >
                预览
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => handleCopyPath(selectedAsset.filepath)}
              >
                复制路径
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => handleOpenFolder(selectedAsset.filepath)}
              >
                打开文件夹
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Replace globals.css with professional styles**

Replace the entire content of `src/app/globals.css` with:

```css
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #1a1a2e;
  color: #e4e4e7;
  line-height: 1.6;
  font-size: 14px;
}

.app-container {
  height: 100vh;
  display: flex;
  flex-direction: column;
}

/* Header */
.app-header {
  background: #16213e;
  padding: 12px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #2d3748;
}

.app-header h1 {
  font-size: 18px;
  font-weight: 600;
  color: #e4e4e7;
}

/* Main Layout */
.main-layout {
  flex: 1;
  display: flex;
  overflow: hidden;
}

/* Sidebar */
.sidebar {
  width: 280px;
  background: #16213e;
  border-right: 1px solid #2d3748;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

.search-section {
  padding: 16px;
  border-bottom: 1px solid #2d3748;
}

.search-input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #2d3748;
  border-radius: 6px;
  background: #1a1a2e;
  color: #e4e4e7;
  font-size: 13px;
  margin-bottom: 10px;
}

.search-input:focus {
  outline: none;
  border-color: #3b82f6;
}

.filter-row {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.filter-select {
  flex: 1;
  padding: 8px 10px;
  border: 1px solid #2d3748;
  border-radius: 6px;
  background: #1a1a2e;
  color: #e4e4e7;
  font-size: 12px;
  cursor: pointer;
}

.full-width {
  width: 100%;
}

/* Category Tabs */
.category-tabs {
  display: flex;
  border-bottom: 1px solid #2d3748;
}

.tab-btn {
  flex: 1;
  padding: 10px;
  background: none;
  border: none;
  color: #9ca3af;
  font-size: 12px;
  cursor: pointer;
  border-bottom: 2px solid transparent;
}

.tab-btn.active {
  color: #3b82f6;
  border-bottom-color: #3b82f6;
}

/* Category List */
.category-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px 0;
}

.category-item {
  padding: 6px 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
}

.category-item:hover {
  background: #1a1a2e;
}

.category-header {
  display: flex;
  align-items: center;
  width: 100%;
}

.folder-icon {
  margin-right: 8px;
  font-size: 14px;
}

.category-name {
  flex: 1;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.category-count {
  font-size: 11px;
  color: #6b7280;
  background: #2d3748;
  padding: 2px 6px;
  border-radius: 10px;
}

/* Tag Section */
.tag-section {
  padding: 16px;
  border-top: 1px solid #2d3748;
}

.section-title {
  font-size: 11px;
  text-transform: uppercase;
  color: #6b7280;
  margin-bottom: 10px;
}

.tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag {
  font-size: 11px;
  padding: 3px 8px;
  background: #2d3748;
  border-radius: 4px;
  color: #9ca3af;
  cursor: pointer;
}

.tag:hover {
  background: #3b82f6;
  color: #fff;
}

/* Content */
.content {
  flex: 1;
  padding: 16px;
  overflow-y: auto;
  background: #1a1a2e;
}

.toolbar {
  margin-bottom: 12px;
}

.stats {
  font-size: 12px;
  color: #6b7280;
}

/* Results */
.results {
  background: #16213e;
  border-radius: 8px;
  overflow: hidden;
}

.asset-item {
  padding: 12px 16px;
  border-bottom: 1px solid #2d3748;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  cursor: pointer;
  transition: background 0.15s;
}

.asset-item:hover {
  background: #1e2a4a;
}

.asset-item:last-child {
  border-bottom: none;
}

.asset-icon {
  font-size: 24px;
  flex-shrink: 0;
}

.asset-info {
  flex: 1;
  min-width: 0;
}

.asset-name {
  font-weight: 500;
  margin-bottom: 4px;
  word-break: break-all;
}

.asset-path {
  font-size: 11px;
  color: #6b7280;
  margin-bottom: 6px;
  font-family: monospace;
  word-break: break-all;
}

.asset-content {
  font-size: 12px;
  color: #9ca3af;
  margin-bottom: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.meta-badge {
  font-size: 10px;
  padding: 2px 6px;
  background: #2d3748;
  border-radius: 3px;
  color: #9ca3af;
}

.meta-tag {
  font-size: 10px;
  padding: 2px 6px;
  background: #1e3a5f;
  border-radius: 3px;
  color: #60a5fa;
}

.asset-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.icon-btn {
  width: 32px;
  height: 32px;
  border: none;
  background: #2d3748;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background: #3b82f6;
}

/* Pagination */
.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 12px;
  padding: 16px;
}

.page-btn {
  padding: 8px 16px;
  border: 1px solid #2d3748;
  background: #16213e;
  border-radius: 6px;
  color: #e4e4e7;
  cursor: pointer;
  font-size: 13px;
}

.page-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.page-btn:hover:not(:disabled) {
  background: #2d3748;
}

.page-info {
  font-size: 13px;
  color: #6b7280;
}

/* Loading & Empty */
.loading {
  text-align: center;
  padding: 60px;
  color: #6b7280;
}

.empty-state {
  text-align: center;
  padding: 60px;
  background: #16213e;
  border-radius: 8px;
}

.empty-state p {
  color: #6b7280;
}

.empty-state .hint {
  font-size: 12px;
  margin-top: 8px;
}

/* Buttons */
.btn {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s;
}

.btn-primary {
  background: #3b82f6;
  color: #fff;
}

.btn-primary:hover {
  background: #2563eb;
}

.btn-secondary {
  background: #2d3748;
  color: #e4e4e7;
}

.btn-secondary:hover {
  background: #374151;
}

/* Modal */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-content {
  background: #16213e;
  border-radius: 12px;
  max-width: 600px;
  width: 90%;
  max-height: 80vh;
  overflow-y: auto;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #2d3748;
}

.modal-header h2 {
  font-size: 16px;
  font-weight: 600;
}

.close-btn {
  width: 32px;
  height: 32px;
  border: none;
  background: none;
  color: #6b7280;
  font-size: 24px;
  cursor: pointer;
}

.close-btn:hover {
  color: #e4e4e7;
}

.modal-body {
  padding: 20px;
}

.detail-row {
  display: flex;
  margin-bottom: 12px;
  gap: 12px;
}

.detail-row label {
  width: 80px;
  flex-shrink: 0;
  font-size: 12px;
  color: #6b7280;
}

.detail-row span {
  flex: 1;
  font-size: 13px;
  word-break: break-all;
}

.detail-row .filepath {
  font-family: monospace;
  font-size: 11px;
}

.detail-row .content-text {
  color: #9ca3af;
  line-height: 1.5;
}

.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.modal-actions {
  display: flex;
  gap: 10px;
  padding: 16px 20px;
  border-top: 1px solid #2d3748;
}
```

---

## Task 8: Verify End-to-End

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`

- [ ] **Step 2: Import the md file**

1. Open http://localhost:3000
2. Click "导入 md" button
3. Confirm the default path or enter: `e:\VSCode_vault\media-asset-library\数据\综合.md`
4. Verify success alert shows import count

- [ ] **Step 3: Test search functionality**

1. Type "海鸥" in search box and press Enter
2. Verify results appear with matching assets
3. Click a result to open detail modal
4. Click "预览" to open in system player

- [ ] **Step 4: Test category navigation**

1. Click year tab and select a year
2. Click project tab to see project list
3. Click disk tab to see disk breakdown
4. Click a tag in the tag cloud to filter

---

## Spec Coverage Check

| Spec Requirement | Implementation |
|-----------------|----------------|
| FTS5 全文搜索 | Task 4: `getAssets` with FTS5 MATCH |
| md 文件导入 | Task 3: parser.ts + Task 5: import API |
| 标签提取 | Task 2: tags.ts |
| 分类导航 | Task 7: category-tabs + sidebar |
| 详情弹窗 | Task 7: modal-overlay |
| 系统播放器预览 | Task 7: handlePreview |
| 复制路径/打开文件夹 | Task 7: handleCopyPath/handleOpenFolder |
| 热门标签云 | Task 7: tag-section |

**All spec requirements covered.**
