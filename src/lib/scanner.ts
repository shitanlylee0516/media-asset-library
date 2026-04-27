import fs from "fs";
import path from "path";
import db from "./db";

interface AssetFile {
  id?: number;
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

const VIDEO_EXTENSIONS = new Set([
  ".mp4", ".mov", ".avi", ".mkv", ".wmv", ".flv", ".webm",
  ".m4v", ".mpg", ".mpeg", ".3gp", ".mts", ".m2ts"
]);

function isVideoFile(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return VIDEO_EXTENSIONS.has(ext);
}

function extractProjectName(filepath: string): string {
  const parts = filepath.split(path.sep);
  if (parts.length >= 2) {
    return parts[parts.length - 2];
  }
  return "";
}

function extractYear(filepath: string): string {
  const match = filepath.match(/20\d{2}/);
  return match ? match[0] : "";
}

function extractDisk(filepath: string): string {
  const match = filepath.match(/^([NST]):/i);
  return match ? match[1].toUpperCase() : "";
}

function scanDirectory(dirPath: string): AssetFile[] {
  const assets: AssetFile[] = [];

  function traverse(currentPath: string) {
    try {
      const entries = fs.readdirSync(currentPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentPath, entry.name);

        if (entry.isDirectory()) {
          traverse(fullPath);
        } else if (entry.isFile() && isVideoFile(entry.name)) {
          try {
            const stats = fs.statSync(fullPath);
            const projectName = extractProjectName(fullPath);
            const year = extractYear(fullPath);
            const disk = extractDisk(fullPath);

            assets.push({
              filename: entry.name,
              filepath: fullPath,
              disk,
              year,
              file_size: stats.size,
              created_at: stats.birthtime.toISOString(),
              updated_at: stats.mtime.toISOString(),
              project_name: projectName,
              category: '',
              content_text: '',
              tags: '',
              file_ext: entry.name.split('.').pop()?.toLowerCase() || '',
            });
          } catch (err) {
            // Skip files we can't stat - log for debugging
            console.warn(`Failed to stat file: ${fullPath}`, err);
          }
        }
      }
    } catch (err) {
      // Skip directories we can't read - log for debugging
      console.warn(`Failed to read directory: ${currentPath}`, err);
    }
  }

  traverse(dirPath);
  return assets;
}

export function scanAndStore(directories: string[]): number {
  const insertStmt = db.prepare(`
    INSERT OR REPLACE INTO assets
    (filename, filepath, disk, year, file_size, created_at, updated_at, project_name, category, content_text, tags, file_ext)
    VALUES (@filename, @filepath, @disk, @year, @file_size, @created_at, @updated_at, @project_name, @category, @content_text, @tags, @file_ext)
  `);

  let totalInserted = 0;

  const insertMany = db.transaction((assets: AssetFile[]) => {
    for (const asset of assets) {
      insertStmt.run(asset);
    }
    return assets.length;
  });

  for (const dir of directories) {
    if (fs.existsSync(dir)) {
      const assets = scanDirectory(dir);
      totalInserted += insertMany(assets);
    }
  }

  return totalInserted;
}

export function getAssets(
  keyword: string = "",
  year: string = "",
  disk: string = "",
  page: number = 1,
  pageSize: number = 20
) {
  let assets: AssetFile[];
  let total: number;

  if (keyword && keyword.trim()) {
    // FTS5 全文搜索
    const escapeFts5 = (s: string) => s.replace(/["\\*]/g, '\\$&');
    const ftsQuery = keyword.split(/\s+/).map(t => `"${escapeFts5(t)}"*`).join(' ');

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

export function updateKeywords(id: number, keywords: string) {
  const stmt = db.prepare("UPDATE assets SET tags = ? WHERE id = ?");
  stmt.run(keywords, id);
}

import { ParsedAsset } from './parser';

export function importAssets(assets: ParsedAsset[]): { inserted: number; updated: number; unchanged: number } {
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

  const insertMany = db.transaction((items: ParsedAsset[]) => {
    let localInserted = 0;
    let localUpdated = 0;
    let localUnchanged = 0;

    for (const asset of items) {
      const file_ext = asset.filename.split('.').pop()?.toLowerCase() || '';
      const result = insertStmt.run({ ...asset, file_ext });
      if (result.changes === 0) {
        localUnchanged++;
      } else if (result.changes === 1) {
        localInserted++;
      } else {
        localUpdated++;
      }
    }
    return { localInserted, localUpdated, localUnchanged };
  });

  for (const asset of assets) {
    const result = insertMany([asset]);
    if (result) {
      inserted += result.localInserted;
      updated += result.localUpdated;
      unchanged += result.localUnchanged;
    }
  }
  return { inserted, updated, unchanged };
}

export function getCategories(filterDisk: string = "", filterYear: string = "") {
  // Check if assets table exists first
  try {
    db.prepare("SELECT 1 FROM assets LIMIT 1").get();
  } catch (error) {
    // Table might not exist yet - return empty categories
    console.warn("Assets table not ready:", error);
    return { byYear: [], byDisk: [], topTags: [] };
  }

  // 年份统计：选了盘符条件后，按盘符筛选年份
  const byYear = filterDisk
    ? (db.prepare(`
        SELECT year, COUNT(*) as count FROM assets
        WHERE disk = @disk
        GROUP BY year ORDER BY year DESC
      `).all({ disk: filterDisk }) as { year: string; count: number }[])
    : (db.prepare(`
        SELECT year, COUNT(*) as count FROM assets GROUP BY year ORDER BY year DESC
      `).all() as { year: string; count: number }[]);

  // 盘符统计：选了年份条件后，按年份筛选盘符
  const byDisk = filterYear
    ? (db.prepare(`
        SELECT disk, COUNT(*) as count FROM assets
        WHERE year = @year
        GROUP BY disk
      `).all({ year: filterYear }) as { disk: string; count: number }[])
    : (db.prepare(`
        SELECT disk, COUNT(*) as count FROM assets GROUP BY disk
      `).all() as { disk: string; count: number }[]);

  // 标签统计（根据当前过滤条件）
  const conditions: string[] = [];
  const params: Record<string, string> = {};

  if (filterDisk) {
    conditions.push("disk = @disk");
    params.disk = filterDisk;
  }
  if (filterYear) {
    conditions.push("year = @year");
    params.year = filterYear;
  }

  const tagWhereClause = conditions.length > 0
    ? `WHERE ${conditions.join(' AND ')} AND tags IS NOT NULL AND tags != ''`
    : `WHERE tags IS NOT NULL AND tags != ''`;

  const popularTags = db.prepare(`
    SELECT tags FROM assets
    ${tagWhereClause}
  `).all(params) as { tags: string }[];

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

  return { byYear, byDisk, topTags };
}
