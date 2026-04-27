import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const dbPath = path.join(process.cwd(), "data", "assets.db");
const dataDir = path.join(process.cwd(), "data");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(dbPath);

// 检查现有数据库结构并迁移
const migrate = db.transaction(() => {
  // 检查 assets 表是否存在
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
  const tableNames = new Set(tables.map(t => t.name));

  // 创建 assets 表（如果不存在）
  if (!tableNames.has('assets')) {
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
  }

  // 检查是否需要添加新列（从旧结构迁移）
  const columns = db.prepare("PRAGMA table_info(assets)").all() as { name: string }[];
  const columnNames = new Set(columns.map(c => c.name));

  // 安全地添加列（如果不存在）
  const addColumnIfNotExists = (name: string, type: string) => {
    if (!columnNames.has(name)) {
      try {
        db.exec(`ALTER TABLE assets ADD COLUMN ${name} ${type}`);
      } catch {
        // 列可能已存在，忽略错误
      }
    }
  };

  addColumnIfNotExists('category', 'TEXT');
  addColumnIfNotExists('content_text', 'TEXT');
  addColumnIfNotExists('tags', 'TEXT');
  addColumnIfNotExists('file_ext', 'TEXT');
  addColumnIfNotExists('file_size', 'INTEGER');
  addColumnIfNotExists('content_hash', 'TEXT');

  // 如果有旧的 size 列，迁移数据到 file_size
  if (columnNames.has('size') && !columnNames.has('file_size')) {
    try {
      db.exec("UPDATE assets SET file_size = (SELECT size FROM assets WHERE id = assets.id)");
    } catch {
      // 忽略
    }
  }

  // 创建 FTS5 表（如果不存在）
  if (!tableNames.has('assets_fts')) {
    db.exec(`
      CREATE VIRTUAL TABLE assets_fts USING fts5(
        filename,
        content_text,
        tags,
        project_name,
        content='assets',
        content_rowid='id'
      )
    `);

    // 创建触发器
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS assets_ai AFTER INSERT ON assets BEGIN
        INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
        VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
      END
    `);
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS assets_ad AFTER DELETE ON assets BEGIN
        INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
        VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
      END
    `);
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS assets_au AFTER UPDATE ON assets BEGIN
        INSERT INTO assets_fts(assets_fts, rowid, filename, content_text, tags, project_name)
        VALUES ('delete', old.id, old.filename, old.content_text, old.tags, old.project_name);
        INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
        VALUES (new.id, new.filename, new.content_text, new.tags, new.project_name);
      END
    `);

    // 为现有数据重建 FTS 索引
    db.exec(`
      INSERT INTO assets_fts(rowid, filename, content_text, tags, project_name)
      SELECT id, filename, COALESCE(content_text, ''), COALESCE(tags, ''), COALESCE(project_name, '') FROM assets
    `);
  }

  // 创建索引
  db.exec("CREATE INDEX IF NOT EXISTS idx_year ON assets(year)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_disk ON assets(disk)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_project_name ON assets(project_name)");
});

try {
  migrate();
} catch (error) {
  throw new Error(`Database migration failed: ${error}`);
}

export default db;
