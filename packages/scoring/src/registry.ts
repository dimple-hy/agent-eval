import { METRICS, DIMENSIONS, type Dimension, type MetricDef } from "@octoagent-eval/protocol"

export const metricRegistry = {
  all: METRICS,
  get(id: string): MetricDef | undefined {
    return METRICS.find((m) => m.id === id)
  },
  listByDimension(d: Dimension): MetricDef[] {
    return METRICS.filter((m) => m.dimension === d)
  },
  dimensions: DIMENSIONS,
}

export function dimensionWeight(d: Dimension): number {
  return METRICS.filter((m) => m.dimension === d).reduce((a, m) => a + m.weight, 0)
}
