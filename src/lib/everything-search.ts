#!/usr/bin/env node

import http, { IncomingMessage } from "http";

const EVERYTHING_HOST = "localhost";
const EVERYTHING_PORT = 8080;

interface SearchResult {
  name: string;
  path: string;
  size?: number;
  date_created?: string;
  date_modified?: string;
}

function search(query: string, callback: (error: Error | null, results: SearchResult[]) => void): void {
  const url = `http://${EVERYTHING_HOST}:${EVERYTHING_PORT}/?search=${encodeURIComponent(query)}&output=json&path_column=1&size_column=1&date_column=1`;

  http.get(url, (res: IncomingMessage) => {
    let data = "";
    res.on("data", (chunk: Buffer) => (data += chunk));
    res.on("end", () => {
      try {
        const results = JSON.parse(data);
        callback(null, results.results || []);
      } catch (e: unknown) {
        callback(e instanceof Error ? e : new Error(String(e)), []);
      }
    });
  }).on("error", (e: Error) => {
    callback(e, []);
  });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

const query = process.argv[2] || "";
if (!query) {
  console.log("用法: node everything-search.js <搜索关键词>");
  process.exit(1);
}

console.log(`正在搜索: ${query}\n`);

search(query, (err, results) => {
  if (err) {
    console.error("搜索失败:", err.message);
    console.log("\n请确保 Everything 的 HTTP 服务器已启用（工具 -> 选项 -> HTTP服务器）");
    process.exit(1);
  }

  if (results.length === 0) {
    console.log("没有找到结果");
    process.exit(0);
  }

  console.log(`找到 ${results.length} 个结果：\n`);

  results.slice(0, 100).forEach((item, i) => {
    const date = item.date_created || item.date_modified || "";
    const size = item.size !== undefined ? formatSize(item.size) : "";
    console.log(`${i + 1}. ${item.name}`);
    console.log(`   ${item.path}`);
    if (size) console.log(`   ${size}  ${date}`);
    console.log("");
  });

  if (results.length > 100) {
    console.log(`（只显示前100个结果，共 ${results.length} 个）`);
  }
});
