import { AppButton } from "@/components/common/AppButton";
import { Notice } from "@/components/common/Notice";

export interface ErrorStateProps {
  /** 原因来自数据层原文，展示层不重写（spec「三态与反馈」）。 */
  message: string;
  onRetry: () => void;
}

/** 错误态：原因 + 重试。应用列表、表列表与记录页共用。 */
export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex flex-col items-start gap-2">
      <Notice tone="destructive" title="加载失败">
        {message}
      </Notice>
      <AppButton variant="outline" size="sm" onClick={onRetry}>
        重试
      </AppButton>
    </div>
  );
}
