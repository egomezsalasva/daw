export function packFilterFields(sampler, start) {
  const filter = sampler.filterFor(start);
  return { filterLow: filter.low, filterHigh: filter.high };
}
