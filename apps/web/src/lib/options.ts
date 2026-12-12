/**
 * 选项文本的拆分（建表初始字段与多选草稿共用）：顿号、逗号、分号与换行都算分隔，
 * 手输与粘贴都会出现这几种；空项丢掉，不生成空选项。
 */
const OPTION_SEPARATORS = /[、，,;；\n]+/;

export function parseOptionNames(text: string): string[] {
  return text
    .split(OPTION_SEPARATORS)
    .map((name) => name.trim())
    .filter((name) => name !== "");
}
