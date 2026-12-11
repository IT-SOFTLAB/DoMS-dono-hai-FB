const KB = 1024;
const MB = 1024 ** 2;
const GB = 1024 ** 3;

export function formatStorage(bytes) {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe === 0) return "0 B";
  if (safe < KB) return `${safe} B`;
  if (safe < MB) return `${(safe / KB).toFixed(2)} KB`;
  if (safe < GB) return `${(safe / MB).toFixed(2)} MB`;
  return `${(safe / GB).toFixed(2)} GB`;
}

export function formatPlanLimit(bytes) {
  const safe = Math.max(0, Number(bytes) || 0);
  const gb = safe / GB;
  if (gb >= 1 && Math.abs(gb - Math.round(gb)) < 1e-6) {
    return `${Math.round(gb)} GB`;
  }
  return formatStorage(safe);
}

export function formatRemainingStorage(remainingBytes, limitBytes) {
  const rem = Math.max(0, Number(remainingBytes) || 0);
  const limit = Math.max(0, Number(limitBytes) || 0);
  if (rem === 0) return "0.00 GB";
  if (rem < GB) {
    if (rem < MB) return `${(rem / KB).toFixed(2)} KB`;
    return `${(rem / MB).toFixed(2)} MB`;
  }
  if (limit > 0 && rem >= limit) {
    return `${(rem / GB).toFixed(2)} GB`;
  }
  const used = Math.max(0, limit - rem);
  const remGb = rem / GB;
  if (used > 0 && used < 0.01 * GB) {
    return `${(Math.floor(remGb * 10000) / 10000).toFixed(4)} GB`;
  }
  return `${(Math.floor(remGb * 100) / 100).toFixed(2)} GB`;
}

export function formatRemainingDetail(quota) {
  if (!quota) return "A valid subscription is required";
  const used = Math.max(0, Number(quota.usedBytes) || 0);
  const rem = Math.max(0, Number(quota.remainingBytes) || 0);
  const limit = Math.max(0, Number(quota.monthlyLimitBytes) || 0);
  if (used === 0) {
    return `0 B used of ${formatPlanLimit(limit)}`;
  }
  if (rem >= GB) {
    const remMb = (rem / MB).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${remMb} MB left of ${formatPlanLimit(limit)}`;
  }
  return `${formatStorage(used)} used of ${formatPlanLimit(limit)}`;
}

export function formatUsagePercent(usedBytes, limitBytes) {
  const used = Math.max(0, Number(usedBytes) || 0);
  const limit = Math.max(0, Number(limitBytes) || 0);
  if (used <= 0 || limit <= 0) return "0%";
  const pct = Math.min(100, (used / limit) * 100);
  if (pct < 0.01) return "< 0.01%";
  if (pct < 1) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}
