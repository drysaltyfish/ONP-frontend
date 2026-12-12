// 生成工具的固定 utils 别名（apps/web/components.json 的 aliases.utils 指向这里）。
// 现有生成件其实直接 import "cn"，并不经过本文件；保留它是因为重新生成组件时生成器会按别名
// 写出 `@/lib/utils` 的导入，届时这里必须已经存在。实现仍是仓库唯一的 cn，
// 不让第二套 class 合并语义进仓库。
export { cn } from "@/lib/cn";
