import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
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

    // 直接使用文件路径，不做 normalize 以避免 Unicode 路径问题
    const filePath = filepath.trim().replace(/\\/g, '/');

    console.log('Import: filepath received:', filepath);
    console.log('Import: filePath after processing:', filePath);

    try {
      const fileStats = await stat(filePath);
      console.log('Import: stat succeeded, isFile:', fileStats.isFile());
      if (!fileStats.isFile()) {
        return NextResponse.json({ error: "Not a file" }, { status: 400 });
      }
    } catch (e: any) {
      console.log('Import: stat error:', e.message);
      return NextResponse.json({ error: "File not found: " + e.message }, { status: 400 });
    }

    if (!filePath.toLowerCase().endsWith('.md')) {
      return NextResponse.json({ error: "Only .md files allowed" }, { status: 400 });
    }

    // 读取 md 文件
    const content = await readFile(filePath, "utf-8");
    const assets = parseMarkdown(content);
    const result = importAssets(assets);

    return NextResponse.json({
      success: true,
      total: assets.length,
      ...result,
    });
  } catch (error) {
    console.error("Import error:", error);
    return NextResponse.json(
      { error: "Failed to import" },
      { status: 500 }
    );
  }
}