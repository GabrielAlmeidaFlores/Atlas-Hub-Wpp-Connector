import {
  CLOUDWATCH_ALARM_STATE_ALARM,
  CLOUDWATCH_ALARM_STATE_OK,
  CONNECTION_STATUS_CONNECTED_VALUE,
  CONNECTION_STATUS_LOGGED_OUT_VALUE,
  CONNECTION_STATUS_PAIRED_VALUE,
  CONNECTION_STATUS_PAIRING_VALUE,
  CONNECTION_STATUS_UNPAIRED_VALUE,
  WORKER_HEALTH_CHECK_FAIL,
  WORKER_HEALTH_CHECK_PASS,
  WORKER_HEALTH_CHECK_UNKNOWN,
  WORKER_HEALTH_CHECK_WARN,
  WORKER_HEALTH_ERROR_CRITICAL_MIN,
  WORKER_HEALTH_ERROR_WARN_MAX,
  WORKER_HEALTH_FAILED_CRITICAL_MIN,
  WORKER_HEALTH_FAILED_WARN_MAX,
  WORKER_HEALTH_MILLISECONDS_PER_MINUTE,
  WORKER_HEALTH_QUEUE_CRITICAL_SECONDS,
  WORKER_HEALTH_QUEUE_WARN_SECONDS,
  WORKER_HEALTH_STATUS_CRITICAL,
  WORKER_HEALTH_STATUS_DEGRADED,
  WORKER_HEALTH_STATUS_HEALTHY,
  WORKER_HEALTH_STUCK_CRITICAL_MINUTES,
  WORKER_HEALTH_STUCK_WARN_MINUTES,
  WORKER_HEALTH_THROTTLE_CRITICAL_MIN,
  WORKER_HEALTH_THROTTLE_WARN_MAX,
  WORKER_HEALTH_ZERO,
} from '@/shared/worker-health/constants';
import type { WorkerAlarmSnapshot } from '@/shared/worker-health/metrics-provider';
import type {
  WorkerHealthCheck,
  WorkerHealthEvaluation,
  WorkerHealthRuleInput,
} from '@/shared/worker-health/types';

const CHECK_LAMBDA_ERRORS = 'lambda-errors';
const CHECK_LAMBDA_THROTTLES = 'lambda-throttles';
const CHECK_DLQ = 'dlq';
const CHECK_QUEUE = 'queue';
const CHECK_FAILED_JOBS = 'failed-jobs';
const CHECK_STUCK_JOBS = 'stuck-jobs';
const CHECK_CONNECTION = 'connection';
const CHECK_ALARMS = 'alarms';

const LABEL_LAMBDA_ERRORS = 'Erros do worker';
const LABEL_LAMBDA_THROTTLES = 'Throttles do worker';
const LABEL_DLQ = 'DLQ';
const LABEL_QUEUE = 'Fila de saída';
const LABEL_FAILED_JOBS = 'Jobs com falha';
const LABEL_STUCK_JOBS = 'Jobs presos';
const LABEL_CONNECTION = 'Conexão';
const LABEL_ALARMS = 'Alarmes';

const EMPTY_VALUE = '-';
const ZERO_VALUE = '0';
const HEALTHY_SUMMARY = 'Todos os checks passaram.';
const SUMMARY_SEPARATOR = ' ';
const SUMMARY_MAX_ITEMS = 2;

const DESCRIPTION_METRICS_MISSING = 'Métricas indisponíveis.';
const DESCRIPTION_QUEUE_MISSING = 'Fila indisponível.';
const DESCRIPTION_JOBS_MISSING = 'Jobs indisponíveis.';
const DESCRIPTION_ALARMS_MISSING = 'Alarmes indisponíveis.';
const DESCRIPTION_CONNECTION_MISSING = 'Conexão indisponível.';
const DESCRIPTION_DLQ_MISSING = 'DLQs indisponíveis.';
const DESCRIPTION_DLQ_PARTIAL = 'Uma das DLQs está indisponível.';
const DESCRIPTION_DLQ_EMPTY = 'DLQs vazias.';
const DESCRIPTION_QUEUE_OK = 'Fila sem atraso relevante.';
const DESCRIPTION_FAILED_EMPTY = 'Nenhum job com falha no período.';
const DESCRIPTION_STUCK_EMPTY = 'Nenhum job preso.';
const DESCRIPTION_CONNECTION_DISCONNECTED = 'WhatsApp desconectado.';
const DESCRIPTION_CONNECTION_PAIRING = 'Conexão em pareamento.';
const DESCRIPTION_CONNECTION_CONNECTED = 'WhatsApp conectado.';
const DESCRIPTION_CONNECTION_UNKNOWN = 'Status de conexão desconhecido.';
const DESCRIPTION_ALARMS_OK = 'Todos os alarmes em OK.';
const DESCRIPTION_ALARMS_EMPTY = 'Nenhum alarme encontrado.';
const DESCRIPTION_ALARMS_NOT_OK = 'Alarme(s) fora do estado OK.';
const DESCRIPTION_ERRORS_EMPTY = 'Nenhum erro de execução no período.';
const DESCRIPTION_THROTTLES_EMPTY = 'Nenhum throttle no período.';

const STUCK_WARN_MS = WORKER_HEALTH_STUCK_WARN_MINUTES * WORKER_HEALTH_MILLISECONDS_PER_MINUTE;
const STUCK_CRITICAL_MS =
  WORKER_HEALTH_STUCK_CRITICAL_MINUTES * WORKER_HEALTH_MILLISECONDS_PER_MINUTE;

function check(
  id: string,
  label: string,
  status: WorkerHealthCheck['status'],
  value: string,
  description: string,
): WorkerHealthCheck {
  return { id, label, status, value, description };
}

function isAlarmInAlarm(alarm: WorkerAlarmSnapshot): boolean {
  const isInAlarm = alarm.state === CLOUDWATCH_ALARM_STATE_ALARM;
  return isInAlarm;
}

function isAlarmOk(alarm: WorkerAlarmSnapshot): boolean {
  const isOk = alarm.state === CLOUDWATCH_ALARM_STATE_OK;
  return isOk;
}

function evaluateErrors(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasMetrics = input.metricsAvailable;
  const isMetricsMissing = !hasMetrics;
  if (isMetricsMissing) {
    return check(
      CHECK_LAMBDA_ERRORS,
      LABEL_LAMBDA_ERRORS,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_METRICS_MISSING,
    );
  }
  const errors = input.errors;
  const isCritical = errors >= WORKER_HEALTH_ERROR_CRITICAL_MIN;
  if (isCritical) {
    return check(
      CHECK_LAMBDA_ERRORS,
      LABEL_LAMBDA_ERRORS,
      WORKER_HEALTH_CHECK_FAIL,
      String(errors),
      `${errors} erros de execução no período.`,
    );
  }
  const hasErrors = errors > WORKER_HEALTH_ZERO;
  const isWarning = hasErrors && errors <= WORKER_HEALTH_ERROR_WARN_MAX;
  if (isWarning) {
    return check(
      CHECK_LAMBDA_ERRORS,
      LABEL_LAMBDA_ERRORS,
      WORKER_HEALTH_CHECK_WARN,
      String(errors),
      `${errors} erro(s) de execução no período.`,
    );
  }
  return check(
    CHECK_LAMBDA_ERRORS,
    LABEL_LAMBDA_ERRORS,
    WORKER_HEALTH_CHECK_PASS,
    String(errors),
    DESCRIPTION_ERRORS_EMPTY,
  );
}

function evaluateThrottles(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasMetrics = input.metricsAvailable;
  const isMetricsMissing = !hasMetrics;
  if (isMetricsMissing) {
    return check(
      CHECK_LAMBDA_THROTTLES,
      LABEL_LAMBDA_THROTTLES,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_METRICS_MISSING,
    );
  }
  const throttles = input.throttles;
  const isCritical = throttles >= WORKER_HEALTH_THROTTLE_CRITICAL_MIN;
  if (isCritical) {
    return check(
      CHECK_LAMBDA_THROTTLES,
      LABEL_LAMBDA_THROTTLES,
      WORKER_HEALTH_CHECK_FAIL,
      String(throttles),
      `${throttles} throttles no período.`,
    );
  }
  const hasThrottles = throttles > WORKER_HEALTH_ZERO;
  const isWarning = hasThrottles && throttles <= WORKER_HEALTH_THROTTLE_WARN_MAX;
  if (isWarning) {
    return check(
      CHECK_LAMBDA_THROTTLES,
      LABEL_LAMBDA_THROTTLES,
      WORKER_HEALTH_CHECK_WARN,
      String(throttles),
      `${throttles} throttle(s) no período.`,
    );
  }
  return check(
    CHECK_LAMBDA_THROTTLES,
    LABEL_LAMBDA_THROTTLES,
    WORKER_HEALTH_CHECK_PASS,
    String(throttles),
    DESCRIPTION_THROTTLES_EMPTY,
  );
}

function evaluateDlq(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasOutbound = input.outboundDlqAvailable;
  const hasWebhook = input.webhookDlqAvailable;
  const hasAnySource = hasOutbound || hasWebhook;
  const isAnySourceMissing = !hasAnySource;
  if (isAnySourceMissing) {
    return check(
      CHECK_DLQ,
      LABEL_DLQ,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_DLQ_MISSING,
    );
  }
  const total = input.outboundDlqVisible + input.webhookDlqVisible;
  const hasMessages = total > WORKER_HEALTH_ZERO;
  if (hasMessages) {
    return check(
      CHECK_DLQ,
      LABEL_DLQ,
      WORKER_HEALTH_CHECK_FAIL,
      String(total),
      `${total} mensagem(ns) na DLQ.`,
    );
  }
  const isPartial = !hasOutbound || !hasWebhook;
  if (isPartial) {
    return check(
      CHECK_DLQ,
      LABEL_DLQ,
      WORKER_HEALTH_CHECK_UNKNOWN,
      ZERO_VALUE,
      DESCRIPTION_DLQ_PARTIAL,
    );
  }
  return check(CHECK_DLQ, LABEL_DLQ, WORKER_HEALTH_CHECK_PASS, ZERO_VALUE, DESCRIPTION_DLQ_EMPTY);
}

function evaluateQueue(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasQueue = input.queueAvailable;
  const isQueueMissing = !hasQueue;
  if (isQueueMissing) {
    return check(
      CHECK_QUEUE,
      LABEL_QUEUE,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_QUEUE_MISSING,
    );
  }
  const age = input.oldestMessageAgeSeconds;
  const isCritical = age > WORKER_HEALTH_QUEUE_CRITICAL_SECONDS;
  if (isCritical) {
    return check(
      CHECK_QUEUE,
      LABEL_QUEUE,
      WORKER_HEALTH_CHECK_FAIL,
      `${age}s`,
      `Mensagem mais antiga há ${age}s na fila.`,
    );
  }
  const isWarning = age > WORKER_HEALTH_QUEUE_WARN_SECONDS;
  if (isWarning) {
    return check(
      CHECK_QUEUE,
      LABEL_QUEUE,
      WORKER_HEALTH_CHECK_WARN,
      `${age}s`,
      `Mensagem mais antiga há ${age}s na fila.`,
    );
  }
  return check(CHECK_QUEUE, LABEL_QUEUE, WORKER_HEALTH_CHECK_PASS, `${age}s`, DESCRIPTION_QUEUE_OK);
}

function evaluateFailedJobs(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasJobs = input.failedJobsAvailable;
  const isJobsMissing = !hasJobs;
  if (isJobsMissing) {
    return check(
      CHECK_FAILED_JOBS,
      LABEL_FAILED_JOBS,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_JOBS_MISSING,
    );
  }
  const count = input.failedJobsCount;
  const isCritical = count >= WORKER_HEALTH_FAILED_CRITICAL_MIN;
  if (isCritical) {
    return check(
      CHECK_FAILED_JOBS,
      LABEL_FAILED_JOBS,
      WORKER_HEALTH_CHECK_FAIL,
      String(count),
      `${count} jobs com falha no período.`,
    );
  }
  const hasFailures = count > WORKER_HEALTH_ZERO;
  const isWarning = hasFailures && count <= WORKER_HEALTH_FAILED_WARN_MAX;
  if (isWarning) {
    return check(
      CHECK_FAILED_JOBS,
      LABEL_FAILED_JOBS,
      WORKER_HEALTH_CHECK_WARN,
      String(count),
      `${count} job(s) com falha no período.`,
    );
  }
  return check(
    CHECK_FAILED_JOBS,
    LABEL_FAILED_JOBS,
    WORKER_HEALTH_CHECK_PASS,
    String(count),
    DESCRIPTION_FAILED_EMPTY,
  );
}

function evaluateStuckJobs(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasJobs = input.stuckJobsAvailable;
  const isJobsMissing = !hasJobs;
  if (isJobsMissing) {
    return check(
      CHECK_STUCK_JOBS,
      LABEL_STUCK_JOBS,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_JOBS_MISSING,
    );
  }
  const count = input.stuckJobsCount;
  const maxAge = input.stuckMaxAgeMs;
  const hasStuck = count > WORKER_HEALTH_ZERO;
  const isCritical = hasStuck && maxAge > STUCK_CRITICAL_MS;
  if (isCritical) {
    return check(
      CHECK_STUCK_JOBS,
      LABEL_STUCK_JOBS,
      WORKER_HEALTH_CHECK_FAIL,
      String(count),
      `${count} job(s) presos há mais de ${WORKER_HEALTH_STUCK_CRITICAL_MINUTES} min.`,
    );
  }
  const isWarning = hasStuck && maxAge > STUCK_WARN_MS;
  if (isWarning) {
    return check(
      CHECK_STUCK_JOBS,
      LABEL_STUCK_JOBS,
      WORKER_HEALTH_CHECK_WARN,
      String(count),
      `${count} job(s) presos há mais de ${WORKER_HEALTH_STUCK_WARN_MINUTES} min.`,
    );
  }
  return check(
    CHECK_STUCK_JOBS,
    LABEL_STUCK_JOBS,
    WORKER_HEALTH_CHECK_PASS,
    String(count),
    DESCRIPTION_STUCK_EMPTY,
  );
}

function evaluateConnection(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasConnection = input.connectionAvailable;
  const isConnectionMissing = !hasConnection;
  if (isConnectionMissing) {
    return check(
      CHECK_CONNECTION,
      LABEL_CONNECTION,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_CONNECTION_MISSING,
    );
  }
  const status = input.connectionStatus;
  const isUnpaired = status === CONNECTION_STATUS_UNPAIRED_VALUE;
  const isLoggedOut = status === CONNECTION_STATUS_LOGGED_OUT_VALUE;
  const isDisconnected = isUnpaired || isLoggedOut;
  if (isDisconnected) {
    return check(
      CHECK_CONNECTION,
      LABEL_CONNECTION,
      WORKER_HEALTH_CHECK_FAIL,
      status,
      DESCRIPTION_CONNECTION_DISCONNECTED,
    );
  }
  const isPairing = status === CONNECTION_STATUS_PAIRING_VALUE;
  if (isPairing) {
    return check(
      CHECK_CONNECTION,
      LABEL_CONNECTION,
      WORKER_HEALTH_CHECK_WARN,
      status,
      DESCRIPTION_CONNECTION_PAIRING,
    );
  }
  const isPaired = status === CONNECTION_STATUS_PAIRED_VALUE;
  const isConnected = status === CONNECTION_STATUS_CONNECTED_VALUE;
  const isActive = isPaired || isConnected;
  const checkStatus = isActive ? WORKER_HEALTH_CHECK_PASS : WORKER_HEALTH_CHECK_UNKNOWN;
  const description = isActive ? DESCRIPTION_CONNECTION_CONNECTED : DESCRIPTION_CONNECTION_UNKNOWN;
  return check(CHECK_CONNECTION, LABEL_CONNECTION, checkStatus, status, description);
}

function evaluateAlarms(input: WorkerHealthRuleInput): WorkerHealthCheck {
  const hasAlarmsSource = input.alarmsAvailable;
  const isAlarmsSourceMissing = !hasAlarmsSource;
  if (isAlarmsSourceMissing) {
    return check(
      CHECK_ALARMS,
      LABEL_ALARMS,
      WORKER_HEALTH_CHECK_UNKNOWN,
      EMPTY_VALUE,
      DESCRIPTION_ALARMS_MISSING,
    );
  }
  const alarmsInAlarm: WorkerAlarmSnapshot[] = [];
  let alarmsNotOk = WORKER_HEALTH_ZERO;
  for (const alarm of input.alarms) {
    const isInAlarm = isAlarmInAlarm(alarm);
    if (isInAlarm) {
      alarmsInAlarm.push(alarm);
    }
    const isOk = isAlarmOk(alarm);
    const isNotOk = !isOk;
    if (isNotOk) {
      alarmsNotOk += 1;
    }
  }
  const hasAlarmItems = input.alarms.length > WORKER_HEALTH_ZERO;
  const isAlarmsEmpty = !hasAlarmItems;
  if (isAlarmsEmpty) {
    return check(
      CHECK_ALARMS,
      LABEL_ALARMS,
      WORKER_HEALTH_CHECK_UNKNOWN,
      ZERO_VALUE,
      DESCRIPTION_ALARMS_EMPTY,
    );
  }
  const alarmCount = alarmsInAlarm.length;
  const hasAlarm = alarmCount > WORKER_HEALTH_ZERO;
  if (hasAlarm) {
    return check(
      CHECK_ALARMS,
      LABEL_ALARMS,
      WORKER_HEALTH_CHECK_FAIL,
      String(alarmCount),
      `${alarmCount} alarme(s) em ALARM.`,
    );
  }
  const hasNonOkAlarm = alarmsNotOk > WORKER_HEALTH_ZERO;
  if (hasNonOkAlarm) {
    return check(
      CHECK_ALARMS,
      LABEL_ALARMS,
      WORKER_HEALTH_CHECK_WARN,
      String(alarmsNotOk),
      DESCRIPTION_ALARMS_NOT_OK,
    );
  }
  return check(
    CHECK_ALARMS,
    LABEL_ALARMS,
    WORKER_HEALTH_CHECK_PASS,
    String(input.alarms.length),
    DESCRIPTION_ALARMS_OK,
  );
}

function summarize(checks: readonly WorkerHealthCheck[]): string {
  const problems: WorkerHealthCheck[] = [];
  for (const item of checks) {
    const isPass = item.status === WORKER_HEALTH_CHECK_PASS;
    const isProblem = !isPass;
    if (isProblem) {
      problems.push(item);
    }
  }
  const hasProblems = problems.length > WORKER_HEALTH_ZERO;
  const hasNoProblems = !hasProblems;
  if (hasNoProblems) {
    return HEALTHY_SUMMARY;
  }
  const limited = problems.slice(0, SUMMARY_MAX_ITEMS);
  const descriptions: string[] = [];
  for (const problem of limited) {
    descriptions.push(problem.description);
  }
  return descriptions.join(SUMMARY_SEPARATOR);
}

function hasFailureStatus(item: WorkerHealthCheck): boolean {
  const isFailure = item.status === WORKER_HEALTH_CHECK_FAIL;
  return isFailure;
}

function hasWarningStatus(item: WorkerHealthCheck): boolean {
  const isWarning = item.status === WORKER_HEALTH_CHECK_WARN;
  const isUnknown = item.status === WORKER_HEALTH_CHECK_UNKNOWN;
  const isWarningOrUnknown = isWarning || isUnknown;
  return isWarningOrUnknown;
}

export function evaluateWorkerHealth(input: WorkerHealthRuleInput): WorkerHealthEvaluation {
  const checks = [
    evaluateErrors(input),
    evaluateThrottles(input),
    evaluateDlq(input),
    evaluateQueue(input),
    evaluateFailedJobs(input),
    evaluateStuckJobs(input),
    evaluateConnection(input),
    evaluateAlarms(input),
  ];
  const hasFailure = checks.some(hasFailureStatus);
  const hasWarning = checks.some(hasWarningStatus);
  const status = hasFailure
    ? WORKER_HEALTH_STATUS_CRITICAL
    : hasWarning
      ? WORKER_HEALTH_STATUS_DEGRADED
      : WORKER_HEALTH_STATUS_HEALTHY;
  return {
    status,
    summary: summarize(checks),
    checks,
  };
}
