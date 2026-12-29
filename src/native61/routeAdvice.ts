/**
 * Returns a short Chinese recovery suggestion for a given error/advice code.
 * Pure, side-effect free, no imports.
 */
export function routeAdvice(code: string): string {
  switch (code) {
    case "schema":
      return "方案格式有误，请简化后重试";
    case "empty":
      return "没有匹配结果，请放宽条件";
    case "budget":
      return "预算已用尽，请停止当前操作";
    case "cancel":
      return "操作已取消，请确认后重新发起";
    default:
      return "出现问题，请检查后重试";
  }
}
