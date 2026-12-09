import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";

export function WorkspacePage() {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-3xl flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-semibold text-foreground">维枢表格</h1>
      <Notice tone="info" title="当前阶段">
        脚手架已就位；契约链路与网格内核按里程碑推进。
      </Notice>
      <div className="flex flex-wrap gap-2">
        <Button>主按钮</Button>
        <Button variant="outline">次按钮</Button>
        <Button variant="ghost">幽灵按钮</Button>
      </div>
    </main>
  );
}
