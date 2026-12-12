import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AppDialogContent } from "@/components/common/AppDialogContent";
import { Dialog, DialogTitle } from "@/components/ui/dialog";

// 生成件的默认关闭按钮把名称写死成英文 Close；仓库外壳必须给出中文名称（票 ui-foundation-14 第 6 条）。
describe("弹层外壳的关闭按钮", () => {
  it("可读名称是中文「关闭」，生成件里的英文 Close 不出现", () => {
    render(
      <Dialog open>
        <AppDialogContent showCloseButton aria-describedby={undefined}>
          <DialogTitle>标题</DialogTitle>
          内容
        </AppDialogContent>
      </Dialog>,
    );

    expect(screen.getByRole("button", { name: "关闭" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("容器自带收起入口时不重复渲染关闭按钮", () => {
    render(
      <Dialog open>
        <AppDialogContent aria-describedby={undefined}>
          <DialogTitle>标题</DialogTitle>
          内容
        </AppDialogContent>
      </Dialog>,
    );

    expect(screen.queryByRole("button", { name: "关闭" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });
});
