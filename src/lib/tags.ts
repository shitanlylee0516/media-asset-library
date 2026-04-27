// 无意义词过滤列表
const STOPWORDS = new Set([
  '的', '和', '是', '在', '有', '了', '与', '或', '等', '以', '及',
  '于', '从', '到', '把', '被', '让', '给', '向', '对', '为', '而',
  '上', '下', '中', '内', '外', '前', '后', '里', '间', '个', '之',
  '又', '也', '都', '很', '要', '会', '能', '可', '将', '进行',
  '并', '不', '这', '那', '哪', '谁', '什么', '怎么', '如何'
]);

/**
 * 从画面内容原文提取标签
 */
export function extractTags(contentText: string): string {
  if (!contentText) return '';

  // 按空格、逗号、换行分词
  const words = contentText
    .split(/[\s,，\n]+/)
    .map(w => w.trim().toLowerCase())
    .filter(w => w.length >= 2 && !STOPWORDS.has(w));

  // 去重，保持顺序
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    if (!seen.has(word)) {
      seen.add(word);
      unique.push(word);
    }
  }

  return unique.join(',');
}

/**
 * 从标签字符串获取标签数组
 */
export function getTagsArray(tags: string | null): string[] {
  if (!tags) return [];
  return tags.split(',').filter(t => t.trim().length > 0);
}