/**
 * 视图类型注册表（票 m2-frontend-12）：视图类型的唯一分派点。
 *
 * 每类声明标签、渲染器、创建时需要的配置项（选哪些字段、必填与否）、默认配置与创建请求体；
 * ViewBar、创建对话框与 RecordsPage 都查这一份，不写第二份类型分支。
 * 看板（票 13）、日历（票 14）与甘特（票 15）的渲染器随注册项登记，记录页只按注册表分派；
 * 表格视图的主渲染器需要写入、列宽与选区，由记录页直接承担，注册项里记 null。
 * 视图配置仍是服务端的唯一权威（docs/adr/0011）：这里只产出「创建请求」的配置小节，不保存已建视图的配置。
 */
import type { ComponentType } from "react";

import type { CalendarConfig } from "@/features/records/calendar";
import { CalendarView } from "@/features/records/CalendarView";
import type { GanttConfig } from "@/features/records/gantt";
import { GanttView } from "@/features/records/GanttView";
import type { KanbanConfig } from "@/features/records/kanban";
import { KanbanView } from "@/features/records/KanbanView";
import { validationFieldEntriesOf } from "@/grid/write";
import type { CellViewField, CellViewRecord } from "@/grid/types";
import type { Field, ViewCreateRequest } from "@/lib/contract";

/** 注册的四类视图；表单视图（form）属后端 M3 的公开提交，不在本里程碑。 */
export type ViewType = "grid" | "kanban" | "calendar" | "gantt";

/** 类型专属配置的键，与契约 ViewConfig 的对应小节同名（config.group、config.date_field…）。 */
export type ViewConfigFieldKey = "group" | "date_field" | "start_field" | "end_field";

/** 配置项能选哪类字段：看板分组要可枚举的单选 / 多选，日历与甘特要日期。 */
export type ViewConfigCandidateKind = "single_select" | "multi_select" | "date";

export interface ViewConfigFieldSpec {
  readonly key: ViewConfigFieldKey;
  /** 表单项名；服务端 422 落到这一项时，原因显示在它下面。 */
  readonly label: string;
  readonly required: boolean;
  /** 可选的字段类型：一个配置项可以接受多种类型（看板分组单选与多选都行）。 */
  readonly candidates: readonly ViewConfigCandidateKind[];
  /** 必须与另一项取不同字段：甘特的结束日期不能等于开始日期。 */
  readonly distinctFrom?: ViewConfigFieldKey;
}

/** 创建表单里的配置草稿：只包含注册表声明过的键，提交前收敛成请求体。 */
export interface ViewConfigDraft {
  group?: string[];
  date_field?: string;
  start_field?: string;
  end_field?: string;
}

/** 配置项的下拉候选：页面传入的字段列表里符合候选类型的那几条。 */
export interface ViewFieldCandidate {
  id: string;
  name: string;
  type: string;
}

export interface ViewConfigFieldError {
  key: ViewConfigFieldKey;
  message: string;
}

/** 专属渲染器消费的配置子集：三类视图的配置键各不相同，取数容器不解释它们。 */
export type ViewRenderConfig = KanbanConfig & CalendarConfig & GanttConfig;

/** 渲染器从容器拿到的数据：取数、分页与三态同一份，视图只取自己需要的字段。 */
export interface ViewRendererProps {
  /** 表级字段（已转单元格视图模型）。 */
  fields: CellViewField[];
  /** 已加载页的记录。 */
  records: CellViewRecord[];
  /** 主字段 id：标题投影；没有主字段时退回记录 id。 */
  primaryFieldId: string | null;
  /** 当前视图配置：各类型只读自己那几项。 */
  config: ViewRenderConfig | null;
  /** 服务端分组摘要被截断：只用于降级提示。 */
  groupsTruncated: boolean;
  /** 服务端记录总数：缺省时界面不假装知道总数。 */
  total: number | undefined;
  loading: boolean;
  error: string | null;
  hasNext: boolean;
  /** 下一页在飞：加载更多据此禁用，避免重复请求。 */
  pending: boolean;
  onNextPage: () => void;
  onRetry: () => void;
  /** 打开记录详情（看板卡片点按）；渲染器不用它的可以忽略。 */
  onOpenRecord?: (recordId: string) => void;
}

export interface ViewTypeRegistration {
  readonly type: ViewType;
  readonly label: string;
  /** 渲染器是否就位；创建候选只列 true 的类型（票 13–15 逐张打开）。 */
  readonly implemented: boolean;
  /**
   * 该类型的专属渲染器；null 表示表格视图——它由记录页的主渲染器承担，
   * 因为它还要列宽、写入与选区，不是「按视图取数 + 展示」能拼出来的。
   */
  readonly renderer: ComponentType<ViewRendererProps> | null;
  readonly configFields: readonly ViewConfigFieldSpec[];
  /** 每次调用返回一份新草稿：表单各自持有，不共享可变数组。 */
  readonly defaultConfig: () => ViewConfigDraft;
  /** 表单草稿 → 创建请求体；配置小节只带注册表声明过的键。 */
  readonly createBody: (name: string, config: ViewConfigDraft) => ViewCreateRequest;
}

const REGISTRATIONS: readonly ViewTypeRegistration[] = [
  {
    type: "grid",
    label: "表格",
    implemented: true,
    renderer: null,
    // 表格没有类型专属配置：不传 config 就是交给服务端默认值。
    configFields: [],
    defaultConfig: () => ({}),
    createBody: (name) => ({ name, type: "grid" }),
  },
  {
    type: "kanban",
    label: "看板",
    // 渲染器由票 13 启用：记录页按注册项分派到看板，创建候选随之打开。
    implemented: true,
    renderer: KanbanView,
    configFields: [
      {
        key: "group",
        label: "分组字段",
        required: true,
        // 后端看板的分组维度接受 single_select 与 multi_select（docs/views.md「类型矩阵」）。
        candidates: ["single_select", "multi_select"],
      },
    ],
    defaultConfig: () => ({ group: [] }),
    createBody: (name, config) => ({
      name,
      type: "kanban",
      config: { group: config.group ?? [] },
    }),
  },
  {
    type: "calendar",
    label: "日历",
    // 渲染器由票 14 启用：记录页按注册项分派到日历，创建候选随之打开。
    implemented: true,
    renderer: CalendarView,
    configFields: [{ key: "date_field", label: "日期字段", required: true, candidates: ["date"] }],
    defaultConfig: () => ({ date_field: "" }),
    createBody: (name, config) => ({
      name,
      type: "calendar",
      config: { date_field: config.date_field ?? "" },
    }),
  },
  {
    type: "gantt",
    label: "甘特",
    // 渲染器由票 15 启用：记录页按注册项分派到甘特，创建候选随之打开。
    implemented: true,
    renderer: GanttView,
    configFields: [
      // 起止是两个不同的日期字段：后端对「相同字段」与「非日期」都返回 422。
      { key: "start_field", label: "开始日期", required: true, candidates: ["date"] },
      {
        key: "end_field",
        label: "结束日期",
        required: true,
        candidates: ["date"],
        distinctFrom: "start_field",
      },
    ],
    defaultConfig: () => ({ start_field: "", end_field: "" }),
    createBody: (name, config) => ({
      name,
      type: "gantt",
      config: { start_field: config.start_field ?? "", end_field: config.end_field ?? "" },
    }),
  },
];

/** 全部注册，顺序即创建对话框里的类型顺序。 */
export const viewTypes: readonly ViewTypeRegistration[] = REGISTRATIONS;

/** 按服务端返回的类型字符串取注册；表单与未来类型返回 null。 */
export function viewTypeOf(type: string): ViewTypeRegistration | null {
  return REGISTRATIONS.find((registration) => registration.type === type) ?? null;
}

/**
 * 当前视图的专属渲染器：表格与未注册类型都返回 null，记录页据此走主表格或「尚未启用」空态。
 * 渲染分派只查这一份注册表，新增视图类型不改记录页。
 */
export function viewRendererOf(type: string): ComponentType<ViewRendererProps> | null {
  return viewTypeOf(type)?.renderer ?? null;
}

/** 创建对话框里可选的类型：渲染器未就位的类型先不给建（票 13–15 打开）。 */
export function creatableViewTypes(): readonly ViewTypeRegistration[] {
  return REGISTRATIONS.filter((registration) => registration.implemented);
}

/**
 * 已实现渲染器的类型（按注册顺序，表格在前）：记录页把它交给 useViews 作默认视图回落的候选集。
 * 「哪些类型能当默认入口」只由这一份注册表回答，页面与 hook 都不另写一份类型清单（票 m2-frontend-17）。
 */
const IMPLEMENTED_TYPES: readonly string[] = REGISTRATIONS.filter(
  (registration) => registration.implemented,
).map((registration) => registration.type);

export function implementedViewTypes(): readonly string[] {
  return IMPLEMENTED_TYPES;
}

/**
 * 页面字段列表 → 配置候选：缺 id 或名称的条目无法成为配置值，直接跳过。
 * 字段列表来自表级字段接口，而不是当前视图的列，配置可以选到当前视图隐藏的字段。
 */
export function viewFieldCandidates(fields: readonly Field[]): ViewFieldCandidate[] {
  const candidates: ViewFieldCandidate[] = [];
  for (const field of fields) {
    if (field.id === undefined || field.id === "" || field.name === undefined) continue;
    candidates.push({ id: field.id, name: field.name, type: field.type ?? "" });
  }
  return candidates;
}

/** 某个配置项的候选：只看字段类型是否落在声明的那几种里（顺序沿用字段列表）。 */
export function candidateFieldsOf(
  kinds: readonly ViewConfigCandidateKind[],
  fields: readonly Field[],
): ViewFieldCandidate[] {
  return viewFieldCandidates(fields).filter((field) => kinds.some((kind) => kind === field.type));
}

/**
 * 草稿里某个配置键的当前值；分组是一个元素的数组，取首项。
 * 创建对话框与本模块的校验共用这一份，两处各写一遍会在分组与单选之间分叉。
 */
export function configValueOf(config: ViewConfigDraft, key: ViewConfigFieldKey): string {
  if (key === "group") return config.group?.[0] ?? "";
  return config[key] ?? "";
}

/** 配置项的表单名，用于本地校验文案。 */
function labelOf(key: ViewConfigFieldKey): string {
  for (const registration of REGISTRATIONS) {
    for (const spec of registration.configFields) {
      if (spec.key === key) return spec.label;
    }
  }
  return key;
}

/**
 * 提交前的本地校验：必填与「起止不能相同」。
 * 候选类型是否合法由下拉限制，服务端仍按自己的矩阵兜底（422 落到具体项）。
 */
export function validateViewConfig(type: string, config: ViewConfigDraft): ViewConfigFieldError[] {
  const registration = viewTypeOf(type);
  if (registration === null) return [];
  const errors: ViewConfigFieldError[] = [];
  for (const spec of registration.configFields) {
    const value = configValueOf(config, spec.key);
    if (value === "") {
      if (spec.required) errors.push({ key: spec.key, message: spec.label + "不能为空" });
      continue;
    }
    if (spec.distinctFrom === undefined) continue;
    const other = configValueOf(config, spec.distinctFrom);
    if (other !== "" && other === value) {
      errors.push({
        key: spec.key,
        message: spec.label + "不能与" + labelOf(spec.distinctFrom) + "是同一字段",
      });
    }
  }
  return errors;
}

const CONFIG_FIELD_KEYS: readonly string[] = ["group", "date_field", "start_field", "end_field"];

/**
 * 后端 422 的 details.fields[0] → 具体配置项（例如 config.group → 分组字段）。
 * 只认 config.<注册过的键>；名称冲突等其它字段不猜归属，返回 null 落到整条原因。
 */
export function configFieldErrorOf(details: unknown): ViewConfigFieldError | null {
  const entry = validationFieldEntriesOf(details)[0];
  if (entry === undefined) return null;
  if (!entry.field.startsWith("config.")) return null;
  const key = entry.field.slice("config.".length);
  if (!CONFIG_FIELD_KEYS.includes(key)) return null;
  return { key: key as ViewConfigFieldKey, message: entry.reason };
}
