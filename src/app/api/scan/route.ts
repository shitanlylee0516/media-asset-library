import { NextResponse } from "next/server";
import { scanAndStore } from "@/lib/scanner";

export async function POST() {
  try {
    const directories = [
      "N:/2013制作项目",
      "N:/2014制作项目",
      "N:/2015制作项目",
      "N:/2016制作项目",
      "N:/2017制作项目",
    ];

    const count = scanAndStore(directories);
    return NextResponse.json({ success: true, scanned: count });
  } catch (error) {
    return NextResponse.json(
      { error: "Scan failed", details: String(error) },
      { status: 500 }
    );
  }
}
