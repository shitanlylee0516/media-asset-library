/**
 * 综合.md 增量同步脚本
 *
 * 用法:
 *   npx tsx scripts/sync-markdown.ts "路径/到/综合.md"
 *   npx tsx scripts/sync-markdown.ts "路径/到/综合.md" --watch
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';

// ===================== 配置 =====================
const DB_PATH = path.join(process.cwd(), 'data', 'assets.db');
const mdFilePath = process.argv[2];

if (!mdFilePath) {
  console.error('用法: npx tsx scripts/sync-markdown.ts "路径/到/综合.md" [--watch]');
  process.exit(1);
}

if (!fs.existsSync(mdFilePath)) {
  console.error(`文件不存在: ${mdFilePath}`);
  process.exit(1);
}

// ===================== 解析器 =====================
interface ParsedAsset {
  filepath: string;
  filename: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
  file_ext: string;
  content_hash: string;
}

const STOPWORDS = new Set([
  '的', '和', '是', '在', '有', '了', '与', '或', '等', '以', '及',
  '于', '从', '到', '把', '被', '让', '给', '向', '对', '为', '而',
  '上', '下', '中', '内', '外', '前', '后', '里', '间', '个', '之',
  '又', '也', '都', '很', '要', '会', '能', '可', '将', '进行',
  '并', '不', '这', '那', '哪', '谁', '什么', '怎么', '如何'
]);

function extractTags(contentText: string): string {
  if (!contentText) return '';
  const words = contentText.split(/[\s,，\n]+/).map(w => w.trim().toLowerCase()).filter(w => w.length >= 2 && !STOPWORDS.has(w));
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const word of words) { if (!seen.has(word)) { seen.add(word); unique.push(word); } }
  return unique.join(',');
}

function parseMarkdown(content: string): ParsedAsset[] {
  // 统一换行符处理（文件是 CRLF）
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const assets: ParsedAsset[] = [];
  let currentYear = '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 年份分类: ## 📁 分类：2013
    const yearMatch = line.match(/##\s*📁\s*分类：(\d{4})/);
    if (yearMatch) { currentYear = yearMatch[1]; i++; continue; }

    // 路径行: "- **路径:** N:\xxx" 或 "- **路径:** T:\xxx"
    // 格式: "- " + "**" + label + "**" + " " + "N:\path"
    // 正则捕获: [1]=label, [2]=filepath
    const pathMatch = line.match(/^\"-\s+\*\*([^\*]+)\*\*\s+([A-Z]:[^\n]+)/);
    if (pathMatch) {
      const label = pathMatch[1];   // e.g. "路径:"
      const filepath = pathMatch[2].trim().replace(/\s+/g, ' ');

      // 收集多行路径续接（缩进超过2空格且不是新块的内容行）
      const pathParts: string[] = [filepath];
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        // 缩进续接行
        if (nextLine.match(/^\s{2,}[^\-\s]/) && !nextLine.match(/^\s*\"-\s+\*\*/) && !nextLine.match(/^\s*##\s/)) {
          pathParts.push(nextLine.trim());
          i = j;
        } else {
          break;
        }
      }
      const fullFilepath = pathParts.join('').replace(/\s+/g, ' ');

      // 跳过空行
      i++;
      while (i < lines.length && lines[i].trim() === '') i++;

      // 收集画面内容（多行直到遇到下一个路径块或分类）
      const contentLines: string[] = [];
      for (let j = i; j < lines.length; j++) {
        const cl = lines[j];
        // 遇到新路径块或分类，停止
        if (cl.match(/^\"-\s+\*\*([^\*]+)\*\*\s+[A-Z]:/) || cl.match(/^##\s/)) {
          i = j; break;
        }
        // 空行也停止（内容结束）
        if (cl.trim() === '' && contentLines.length > 0) {
          i = j; break;
        }
        contentLines.push(cl);
        i = j;
      }

      // 提取画面内容
      let contentText = '';
      if (contentLines.length > 0) {
        const rawContent = contentLines.join('\n');
        // 支持 "**画面内容:**" 和 "**画面内容:" 两种格式（冒号位置不同）
        const contentMatch = rawContent.match(/\*\*画面内容:\s*([\s\S]*?)$/m);
        if (contentMatch) {
          contentText = contentMatch[1].replace(/^[\s\-]+/gm, '').trim();
        } else {
          contentText = rawContent.replace(/^[\s\-]+/gm, '').trim();
        }
      }

      // 提取字段
      const diskMatch = fullFilepath.match(/^([NST]):/i);
      const disk = diskMatch ? diskMatch[1].toUpperCase() : '';
      const filename = fullFilepath.split(/[\\/]/).pop() || '';
      const parts = fullFilepath.split(/[\\/]/);
      const project_name = parts.length >= 2 ? parts[1].replace(/\d{4}制作项目/, '') : '';
      const tags = extractTags(contentText);
      const file_ext = filename.split('.').pop()?.toLowerCase() || '';
      const content_hash = crypto.createHash('md5').update(contentText).digest('hex');

      assets.push({ filepath: fullFilepath, filename, disk, year: currentYear, project_name, category: '', content_text: contentText, tags, file_ext, content_hash });
      continue;
    }
    i++;
  }

  return assets;
}

// ===================== 数据库 =====================
function ensureDbSchema(db: Database.Database) {
  db.exec(`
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
      content_hash TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
      filename, content_text, tags, project_name,
      content='assets', content_rowid='id'
    )
  `);

  db.exec(`CREATE TRIGGER IF NOT EXISTS assets_ai AFTER INSERT ON assets BEGIN INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name) VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS assets_ad AFTER DELETE ON assets BEGIN INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name) VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS assets_au AFTER UPDATE ON assets BEGIN INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name) VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name); INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name) VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name); END`);

  db.exec("CREATE INDEX IF NOT EXISTS idx_year ON assets(year)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_disk ON assets(disk)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_project_name ON assets(project_name)");
}

function importAssets(db: Database.Database, assets: ParsedAsset[]): { inserted: number; updated: number; unchanged: number } {
  const insertStmt = db.prepare(`
    INSERT INTO assets
      (filepath, filename, disk, year, project_name, category, content_text, tags, file_size, file_ext, content_hash)
    VALUES
      (@filepath, @filename, @disk, @year, @project_name, @category, @content_text, @tags, 0, @file_ext, @content_hash)
    ON CONFLICT(filepath) DO UPDATE SET
      content_text = excluded.content_text,
      tags = excluded.tags,
      content_hash = excluded.content_hash,
      updated_at = CURRENT_TIMESTAMP
    WHERE excluded.content_hash != assets.content_hash
  `);

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;

  const importMany = db.transaction((items: ParsedAsset[]) => {
    for (const asset of items) {
      const result = insertStmt.run(asset);
      if (result.changes === 0) { unchanged++; }
      else if (result.changes === 1) { inserted++; }
      else { updated++; }
    }
  });

  importMany(assets);
  return { inserted, updated, unchanged };
}

// ===================== 主逻辑 =====================
const db = new Database(DB_PATH);
ensureDbSchema(db);

const content = fs.readFileSync(mdFilePath, 'utf-8');
const assets = parseMarkdown(content);

console.log(`\n解析到 ${assets.length} 条素材记录`);

const result = importAssets(db, assets);
console.log(`导入完成: 新增 ${result.inserted} | 更新 ${result.updated} | 未变 ${result.unchanged}`);

const total = db.prepare('SELECT COUNT(*) as count FROM assets').get() as { count: number };
const byYear = db.prepare('SELECT year, COUNT(*) as count FROM assets GROUP BY year ORDER BY year DESC LIMIT 5').all() as { year: string; count: number }[];
console.log(`\n数据库总计: ${total.count} 条`);
console.log('按年份分布:', byYear.map(y => `${y.year}(${y.count})`).join(', '));

db.close();

if (process.argv.includes('--watch')) {
  console.log(`\n监听文件变化... (${mdFilePath})`);
  fs.watchFile(mdFilePath, { interval: 5000 }, (curr, prev) => {
    if (curr.mtime > prev.mtime) {
      console.log('\n检测到文件更新，重新同步...');
      const newContent = fs.readFileSync(mdFilePath, 'utf-8');
      const newAssets = parseMarkdown(newContent);
      const newDb = new Database(DB_PATH);
      const res = importAssets(newDb, newAssets);
      console.log(`导入完成: 新增 ${res.inserted} | 更新 ${res.updated} | 未变 ${res.unchanged}`);
      newDb.close();
    }
  });
}
