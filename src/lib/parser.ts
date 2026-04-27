import { extractTags } from './tags';
import crypto from 'crypto';

export interface ParsedAsset {
  filepath: string;
  filename: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
  content_hash: string;
}

/**
 * 解析综合.md 文件内容
 * 支持多行路径续接和内容描述
 */
export function parseMarkdown(content: string): ParsedAsset[] {
  const assets: ParsedAsset[] = [];
  const lines = content.split('\n').map(l => l.replace(/\r$/, ''));

  let currentYear = '';

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 匹配年份分类: ## 📁 分类：2013
    const yearMatch = line.match(/##\s*📁\s*分类：(\d{4})/);
    if (yearMatch) {
      currentYear = yearMatch[1];
      i++;
      continue;
    }

    // 匹配路径块开始: "- **路径:** T:\xxx"
    const pathMatch = line.match(/^\"-\s+\*\*([^\*]+)\*\*\s+([A-Z]:[^\n]+)/);
    if (pathMatch) {
      // 收集多行路径（连续的非空缩进行属于路径的一部分）
      const pathParts: string[] = [pathMatch[1].trim()];
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        // 下一行如果是缩进但不是 "- **画面内容:" 则认为是路径续接
        if (nextLine.match(/^\s{2,}[^\-\s]/)) {
          pathParts.push(nextLine.trim());
          i = j;
        } else if (nextLine.match(/^\s*\"-\s*\*\*[^\*]+\*\*:/) || nextLine.match(/^\s*##\s/)) {
          // 遇到下一个块或新分类，停止
          break;
        } else {
          break;
        }
      }
      const filepath = pathParts.join('').replace(/\s+/g, ' ');

      // 跳过路径行和可能的空行，到达画面内容
      i++;
      while (i < lines.length && lines[i].trim() === '') i++;

      // 提取画面内容（多行直到遇到下一个路径块或空行或分类）
      const contentLines: string[] = [];
      for (let j = i; j < lines.length; j++) {
        const cl = lines[j];
        if (cl.match(/^\"-\s+\*\*([^\*]+)\*\*/) || cl.match(/^##\s/)) {
          i = j; // 回退，让外层循环处理
          break;
        }
        if (cl.trim() === '' && contentLines.length > 0) {
          i = j;
          break;
        }
        contentLines.push(cl);
        i = j;
      }

      let contentText = '';
      if (contentLines.length > 0) {
        const rawContent = contentLines.join('\n');
        // 支持 "- **画面内容:**" 和 "  - **画面内容:**" 两种格式
        const contentMatch = rawContent.match(/\*\*画面内容:\s*([\s\S]*?)$/m);
        if (contentMatch) {
          contentText = contentMatch[1].replace(/^[\s\-]+/gm, '').trim();
        } else {
          // 没有标签行，纯内容
          contentText = rawContent.replace(/^[\s\-]+/gm, '').trim();
        }
      }

      // 从路径提取盘符和文件名
      const diskMatch = filepath.match(/^([NST]):/i);
      const disk = diskMatch ? diskMatch[1].toUpperCase() : '';
      const filename = filepath.split(/[\\/]/).pop() || '';

      // 从路径提取项目名（第二级目录）
      const parts = filepath.split(/[\\/]/);
      const project_name = parts.length >= 2 ? parts[1].replace(/\d{4}制作项目/, '') : '';

      const tags = extractTags(contentText);
      const content_hash = crypto.createHash('md5').update(contentText).digest('hex');

      assets.push({
        filepath,
        filename,
        disk,
        year: currentYear,
        project_name,
        category: '',
        content_text: contentText,
        tags,
        content_hash,
      });
    } else {
      i++;
    }
  }

  return assets;
}