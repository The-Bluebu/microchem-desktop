export function retryText34(reason: "expired" | "cancel" | "stale" | "budget"): string {
  const map: Record<"expired" | "cancel" | "stale" | "budget", string> = {
    expired: "原计划已过期，请重新提交本地计划，不得自动重试；此前批准不延续。",
    cancel: "操作已取消，请重新发起本地计划并确认；不会自动重试，旧批准不继承。",
    stale: "计划信息已失效，请重建本地计划后再审；禁止自动重试，旧批准作废。",
    budget: "额度不足，请调整本地计划并重新申请；不可自动重试，历史批准不保留。",
  };
  return map[reason];
}
