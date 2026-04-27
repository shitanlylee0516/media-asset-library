import { NextRequest, NextResponse } from "next/server";
import { getAssets, updateKeywords } from "@/lib/scanner";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const keyword = searchParams.get("keyword") || "";
  const year = searchParams.get("year") || "";
  const disk = searchParams.get("disk") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "20") || 20));

  const result = getAssets(keyword, year, disk, page, pageSize);
  return NextResponse.json(result);
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { id, keywords } = body;

    if (!id || keywords === undefined) {
      return NextResponse.json(
        { error: "Missing id or keywords" },
        { status: 400 }
      );
    }

    updateKeywords(id, keywords);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to update keywords" },
      { status: 500 }
    );
  }
}
