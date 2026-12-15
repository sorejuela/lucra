export type RootCauseCode =
  | "CARRIER_DELAY_RETURNS"
  | "PRODUCT_DEFECT"
  | "SHIPPING_SUBSIDY"
  | "HEALTHY";

export interface QualitySummary {
  total_raw_records: number;
  sales_rows: number;
  erp_items: number;
  shipments_rows: number;
  returns_records: number;
  valid_orders: number;
  normalized_fields: number;
  duplicates_removed: number;
  quarantined_count: number;
  quality_score_pct: number;
}

export interface Kpis {
  orders_count: number;
  units_sold: number;
  gross_revenue: number;
  net_sales: number;
  apparent_gross_margin: number;
  apparent_margin_pct: number;
  real_net_margin: number;
  real_margin_pct: number;
  margin_gap_usd: number;
  total_margin_leakage: number;
  leaking_skus_count: number;
  recoverable_monthly_usd: number;
  projected_net_margin_usd: number;
  late_delivery_rate_pct: number;
  return_rate_pct: number;
  shipping_subsidy_usd: number;
  return_direct_cost_usd: number;
}

export interface WaterfallStep {
  step: string;
  amount: number;
  type: "start" | "cost" | "end";
}

export interface ExecutiveBrief {
  verdict: string;
  findings: string[];
  action_plan: string[];
  inaction_risk: string;
}

export interface FinOpsUsageMetrics {
  raw_kb: number;
  curated_kb: number;
  lambda_ms_total: number;
  bedrock_input_tokens: number;
  bedrock_output_tokens: number;
  pricing_basis: string;
}

export interface FinOpsInfo {
  s3_usd: number;
  step_functions_usd: number;
  lambda_usd: number;
  dynamodb_usd: number;
  bedrock_usd: number;
  total_run_usd: number;
  traditional_bi_monthly_usd: number;
  records_processed: number;
  usage_metrics?: FinOpsUsageMetrics;
}

export interface RunSummary {
  run_id: string;
  label: string;
  scenario: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  stage: string;
  created_at: string;
  completed_at?: string;
  duration_ms?: number;
  brief_source?: string;
  kpis?: Kpis;
  quality_summary?: QualitySummary;
}

export interface NumberVerification {
  verified: number;
  total: number;
  unverified: string[];
}

export interface RunMeta extends RunSummary {
  execution_id?: string;
  error?: string;
  etl_ms?: number;
  analytics_ms?: number;
  brief_ms?: number;
  brief_verification?: NumberVerification;
  waterfall?: WaterfallStep[];
  executive_brief?: ExecutiveBrief;
  finops?: FinOpsInfo;
  quarantine_key?: string;
  curated_key?: string;
}

export interface SkuMetric {
  sku_id: string;
  product_name: string;
  category: string;
  orders: number;
  units: number;
  gross_revenue: number;
  net_sales: number;
  product_cost: number;
  payment_fee: number;
  shipping_subsidy: number;
  return_cost: number;
  apparent_gross_margin: number;
  apparent_margin_pct: number;
  real_net_margin: number;
  real_margin_pct: number;
  late_rate_pct: number;
  return_rate_pct: number;
  free_shipping_pct: number;
  root_cause: RootCauseCode;
  root_cause_label: string;
  dominant_carrier_region: string;
  worst_region_margin: number;
  recommended_action: string;
  estimated_recovery_usd: number;
}

export interface CarrierRegionCell {
  carrier: string;
  region: string;
  orders: number;
  net_sales: number;
  real_net_margin: number;
  real_margin_pct: number;
  late_rate_pct: number;
  return_rate_pct: number;
  avg_carrier_cost: number;
  avg_delay_days: number;
  benchmark_carrier: string;
  benchmark_margin_pct: number;
  is_losing: boolean;
}

export interface CarrierSwitchLever {
  id: string;
  from_carrier: string;
  to_carrier: string;
  region: string;
  orders: number;
  current_margin_usd: number;
  current_late_rate_pct: number;
  benchmark_late_rate_pct: number;
}

export interface DefectiveSkuLever {
  sku_id: string;
  product_name: string;
  current_margin_usd: number;
  return_rate_pct: number;
  root_cause: RootCauseCode;
}

export interface QuarantineIssue {
  source: string;
  record_id: string;
  reason: string;
  detail: string;
}

export interface ProjectedSkuMetric {
  sku_id: string;
  product_name: string;
  gross_revenue: number;
  baseline_real_margin: number;
  projected_real_margin: number;
  delta_usd: number;
  paused: boolean;
}

export interface SimulationResult {
  baseline_net_margin: number;
  projected_net_margin: number;
  recovered_usd: number;
  baseline_margin_pct: number;
  projected_margin_pct: number;
  margin_pts_delta: number;
  breakdown_by_lever: {
    carrier_optimization_usd: number;
    free_shipping_threshold_usd: number;
    defect_remediation_usd: number;
    price_and_pause_usd: number;
  };
  projected_skus?: ProjectedSkuMetric[];
}

export interface RunDetail {
  skus: SkuMetric[];
  carrier_region_matrix: CarrierRegionCell[];
  levers: {
    carrier_switches: CarrierSwitchLever[];
    defective_skus: DefectiveSkuLever[];
  };
  recommended_simulation: SimulationResult;
  quarantine_sample: QuarantineIssue[];
}

export interface FullRunResponse {
  meta: RunMeta;
  detail: RunDetail | null;
}

export interface SimulationParams {
  enabled_carrier_switches: string[];
  free_shipping_threshold_usd: number;
  defect_fix_skus: string[];
  paused_skus: string[];
  price_increase_pct: number;
}

export interface AskBedrockResponse {
  answer: string;
  model_source: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  latency_ms: number;
  verification?: NumberVerification;
}
