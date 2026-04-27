import { NextRequest, NextResponse } from "next/server";
import { getCategories } from "@/lib/scanner";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const disk = searchParams.get("disk") || "";
    const year = searchParams.get("year") || "";

    const categories = getCategories(disk, year);
    return NextResponse.json(categories);
  } catch (error) {
    console.error("Categories error:", error);
    return NextResponse.json(
      { error: "Failed to get categories" },
      { status: 500 }
    );
  }
}