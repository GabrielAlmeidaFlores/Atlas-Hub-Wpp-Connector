import {
  CloudWatchClient,
  DescribeAlarmsCommand,
  GetMetricStatisticsCommand,
} from '@aws-sdk/client-cloudwatch';
import type { Datapoint, MetricAlarm, Statistic } from '@aws-sdk/client-cloudwatch';
import {
  ALARM_NAME_PREFIX,
  AWS_REGION,
  OUTBOUND_WORKER_FUNCTION_NAME,
  STAGE,
} from '@/shared/core/env';
import { EMPTY_STRING } from '@/shared/core/constants';
import {
  CLOUDWATCH_ALARM_STATE_UNKNOWN,
  CLOUDWATCH_DIMENSION_FUNCTION_NAME,
  CLOUDWATCH_METRIC_DURATION,
  CLOUDWATCH_METRIC_ERRORS,
  CLOUDWATCH_METRIC_INVOCATIONS,
  CLOUDWATCH_METRIC_THROTTLES,
  CLOUDWATCH_NAMESPACE_LAMBDA,
  CLOUDWATCH_STATISTIC_AVERAGE,
  CLOUDWATCH_STATISTIC_MAXIMUM,
  CLOUDWATCH_STATISTIC_SUM,
  WORKER_HEALTH_ZERO,
} from '@/shared/worker-health/constants';

const CLOUDWATCH_ENDPOINT_REGION = AWS_REGION;
const STAGE_SUFFIX = `-${STAGE}`;
const SUM_STATISTICS: readonly Statistic[] = [CLOUDWATCH_STATISTIC_SUM];
const DURATION_STATISTICS: readonly Statistic[] = [
  CLOUDWATCH_STATISTIC_AVERAGE,
  CLOUDWATCH_STATISTIC_MAXIMUM,
];

export interface WorkerMetricsBucket {
  readonly startAt: string;
  readonly invocations: number;
  readonly errors: number;
}

export interface WorkerMetricsSnapshot {
  readonly invocations: number;
  readonly errors: number;
  readonly throttles: number;
  readonly avgDurationMs: number;
  readonly maxDurationMs: number;
  readonly buckets: readonly WorkerMetricsBucket[];
}

export interface WorkerAlarmSnapshot {
  readonly name: string;
  readonly state: string;
  readonly reason?: string;
}

export interface WorkerMetricsProvider {
  getMetrics(from: Date, to: Date, periodSeconds: number): Promise<WorkerMetricsSnapshot>;
  getAlarms(): Promise<readonly WorkerAlarmSnapshot[]>;
}

let cloudWatchClient: CloudWatchClient | undefined;

function getCloudWatchClient(): CloudWatchClient {
  const client = cloudWatchClient ?? new CloudWatchClient({ region: CLOUDWATCH_ENDPOINT_REGION });
  cloudWatchClient = client;
  return client;
}

function datapointTimestamp(datapoint: Datapoint): string {
  const timestamp = datapoint.Timestamp;
  const isTimestampMissing = timestamp === undefined;
  if (isTimestampMissing) {
    return new Date(WORKER_HEALTH_ZERO).toISOString();
  }
  return timestamp.toISOString();
}

function datapointValue(datapoint: Datapoint): number {
  return datapoint.Sum ?? datapoint.Average ?? datapoint.Maximum ?? WORKER_HEALTH_ZERO;
}

async function fetchMetric(
  metricName: string,
  statistics: readonly Statistic[],
  from: Date,
  to: Date,
  periodSeconds: number,
): Promise<readonly Datapoint[]> {
  const result = await getCloudWatchClient().send(
    new GetMetricStatisticsCommand({
      Namespace: CLOUDWATCH_NAMESPACE_LAMBDA,
      MetricName: metricName,
      Dimensions: [
        { Name: CLOUDWATCH_DIMENSION_FUNCTION_NAME, Value: OUTBOUND_WORKER_FUNCTION_NAME },
      ],
      StartTime: from,
      EndTime: to,
      Period: periodSeconds,
      Statistics: [...statistics],
    }),
  );
  return result.Datapoints ?? [];
}

function buildBuckets(
  invocations: readonly Datapoint[],
  errors: readonly Datapoint[],
): readonly WorkerMetricsBucket[] {
  const errorsByTimestamp = new Map<string, number>();
  for (const datapoint of errors) {
    errorsByTimestamp.set(datapointTimestamp(datapoint), datapointValue(datapoint));
  }
  const buckets: WorkerMetricsBucket[] = [];
  for (const datapoint of invocations) {
    const startAt = datapointTimestamp(datapoint);
    const errorCount = errorsByTimestamp.get(startAt) ?? WORKER_HEALTH_ZERO;
    buckets.push({
      startAt,
      invocations: datapointValue(datapoint),
      errors: errorCount,
    });
  }
  buckets.sort(byStartAt);
  return buckets;
}

function byStartAt(first: WorkerMetricsBucket, second: WorkerMetricsBucket): number {
  return first.startAt.localeCompare(second.startAt);
}

function sumDatapoints(datapoints: readonly Datapoint[]): number {
  let total = WORKER_HEALTH_ZERO;
  for (const datapoint of datapoints) {
    total += datapointValue(datapoint);
  }
  return total;
}

function averageDatapoints(datapoints: readonly Datapoint[]): number {
  const total = sumDatapoints(datapoints);
  const count = datapoints.length;
  const hasDatapoints = count > WORKER_HEALTH_ZERO;
  return hasDatapoints ? total / count : WORKER_HEALTH_ZERO;
}

function maxDatapoint(datapoints: readonly Datapoint[]): number {
  let maximum = WORKER_HEALTH_ZERO;
  for (const datapoint of datapoints) {
    const value = datapoint.Maximum ?? WORKER_HEALTH_ZERO;
    maximum = value > maximum ? value : maximum;
  }
  return maximum;
}

function toAlarmSnapshot(alarm: MetricAlarm): WorkerAlarmSnapshot {
  const name = alarm.AlarmName ?? EMPTY_STRING;
  const state = alarm.StateValue ?? CLOUDWATCH_ALARM_STATE_UNKNOWN;
  const reason = alarm.StateReason;
  const hasReason = reason !== undefined;
  return {
    name,
    state,
    ...(hasReason ? { reason } : {}),
  };
}

function isStageAlarm(alarm: MetricAlarm): boolean {
  const name = alarm.AlarmName ?? EMPTY_STRING;
  return name.includes(STAGE_SUFFIX);
}

export class CloudWatchWorkerMetricsProvider implements WorkerMetricsProvider {
  async getMetrics(from: Date, to: Date, periodSeconds: number): Promise<WorkerMetricsSnapshot> {
    const [invocations, errors, throttles, duration] = await Promise.all([
      fetchMetric(CLOUDWATCH_METRIC_INVOCATIONS, SUM_STATISTICS, from, to, periodSeconds),
      fetchMetric(CLOUDWATCH_METRIC_ERRORS, SUM_STATISTICS, from, to, periodSeconds),
      fetchMetric(CLOUDWATCH_METRIC_THROTTLES, SUM_STATISTICS, from, to, periodSeconds),
      fetchMetric(CLOUDWATCH_METRIC_DURATION, DURATION_STATISTICS, from, to, periodSeconds),
    ]);
    return {
      invocations: sumDatapoints(invocations),
      errors: sumDatapoints(errors),
      throttles: sumDatapoints(throttles),
      avgDurationMs: averageDatapoints(duration),
      maxDurationMs: maxDatapoint(duration),
      buckets: buildBuckets(invocations, errors),
    };
  }

  async getAlarms(): Promise<readonly WorkerAlarmSnapshot[]> {
    const result = await getCloudWatchClient().send(
      new DescribeAlarmsCommand({ AlarmNamePrefix: ALARM_NAME_PREFIX }),
    );
    const alarms = result.MetricAlarms ?? [];
    const stageAlarms: WorkerAlarmSnapshot[] = [];
    for (const alarm of alarms) {
      const isStage = isStageAlarm(alarm);
      if (isStage) {
        stageAlarms.push(toAlarmSnapshot(alarm));
      }
    }
    return stageAlarms;
  }
}
