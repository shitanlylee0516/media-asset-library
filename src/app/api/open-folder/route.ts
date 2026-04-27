import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";

export async function POST(request: NextRequest) {
  try {
    const { filepath } = await request.json();

    if (!filepath) {
      return NextResponse.json({ error: "Missing filepath" }, { status: 400 });
    }

    // Windows 命令：用 explorer.exe 打开文件夹并选中文件
    const cmd = `start explorer /select,"${filepath.replace(/"/g, '')}"`;

    exec(cmd, (error) => {
      if (error) {
        console.error("Failed to open folder:", error);
        // Note: We can't return an error response here since the response is already sent
        // The error will be logged but client will see success
      }
    });

    // For Windows explorer, we consider it success if the command was sent
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Open folder error:", error);
    return NextResponse.json({ error: "Failed to open folder" }, { status: 500 });
  }
}