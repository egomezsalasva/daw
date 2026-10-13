/** Normalize batch slice refs to `{ takeId, start }` (supports legacy number starts). */
export function normalizeBatchEntries(raw, fallbackTakeId = null) {
  if (!Array.isArray(raw)) {
    return [];
  }
  const fallback = fallbackTakeId != null ? String(fallbackTakeId) : "";
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    let takeId = fallback;
    let start = NaN;
    if (item && typeof item === "object" && !Array.isArray(item)) {
      takeId = String(item.takeId ?? item.sampleRecordingId ?? fallback);
      start = Number(item.start);
    } else {
      start = Number(item);
    }
    if (!takeId || !Number.isFinite(start)) {
      continue;
    }
    const key = `${takeId}:${start}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ takeId, start });
  }
  return out;
}

export function batchEntriesFromBinding(binding) {
  if (!binding) {
    return [];
  }
  if (Array.isArray(binding.entries) && binding.entries.length) {
    return normalizeBatchEntries(
      binding.entries,
      binding.takeId ?? binding.sampleRecordingId
    );
  }
  if (binding.random && Array.isArray(binding.starts)) {
    return normalizeBatchEntries(
      binding.starts,
      binding.takeId ?? binding.sampleRecordingId
    );
  }
  return [];
}

export function batchEntryKey(entry) {
  if (!entry) {
    return "";
  }
  return `${entry.takeId}:${entry.start}`;
}
