export const SERVICE_NAME = 'atlas-hub-wpp-connector';
export const HEALTH_STATUS = 'ok';

export const ENV_STAGE = 'STAGE';
export const ENV_LOG_LEVEL = 'LOG_LEVEL';
export const ENV_CORS_ORIGINS = 'CORS_ORIGINS';
export const ENV_ATLAS_WEBHOOK_SECRET = 'ATLAS_WEBHOOK_SECRET';

export const DEFAULT_STAGE = 'dev';
export const STAGE_PROD = 'prod';
export const DEFAULT_LOG_LEVEL = 'INFO';
export const DEFAULT_CORS_ORIGINS = '*';
export const EMPTY_STRING = '';
export const CSV_SEPARATOR = ',';
export const PATH_SEPARATOR = '.';
export const TYPEOF_STRING = 'string';
export const TYPEOF_NUMBER = 'number';
export const TYPEOF_BOOLEAN = 'boolean';

export const LOG_LEVEL_DEBUG = 'DEBUG';
export const LOG_LEVEL_INFO = 'INFO';
export const LOG_LEVEL_WARN = 'WARN';
export const LOG_LEVEL_ERROR = 'ERROR';
export const LOG_LEVEL_PRIORITY = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
} as const;
export const LOG_UNKNOWN = 'unknown';
export const LOG_LOCAL = 'local';
export const NEW_LINE = '\n';

export const CONTENT_TYPE_HEADER = 'Content-Type';
export const CONTENT_TYPE_JSON = 'application/json';
export const CORS_ORIGIN_ANY = '*';
export const CORS_ALLOW_HEADERS = 'Content-Type,Authorization,X-Atlas-Signature';
export const CORS_ALLOW_METHODS = 'GET,POST,OPTIONS';
export const CORS_ALLOW_CREDENTIALS = 'true';
export const CORS_ORIGIN_HEADER = 'origin';
export const CORS_ORIGIN_HEADER_CAPITALIZED = 'Origin';

export const HTTP_OK = 200;
export const HTTP_CREATED = 201;
export const HTTP_ACCEPTED = 202;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_REQUEST_TIMEOUT = 408;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;
export const HTTP_GONE = 410;
export const HTTP_INTERNAL_SERVER_ERROR = 500;
export const HTTP_BAD_GATEWAY = 502;
export const HTTP_TOO_EARLY = 425;
export const HTTP_TOO_MANY_REQUESTS = 429;
export const HTTP_SERVICE_UNAVAILABLE = 503;

export const CODE_UNAUTHENTICATED = 'UNAUTHENTICATED';
export const CODE_FORBIDDEN = 'FORBIDDEN';
export const CODE_VALIDATION_ERROR = 'VALIDATION_ERROR';
export const CODE_NOT_FOUND = 'NOT_FOUND';
export const CODE_CONFLICT = 'CONFLICT';
export const CODE_GONE = 'GONE';
export const CODE_INTERNAL_ERROR = 'INTERNAL_ERROR';
export const CODE_TOO_MANY_REQUESTS = 'TOO_MANY_REQUESTS';

export const ERROR_BAD_REQUEST = 'Bad Request';
export const ERROR_UNAUTHORIZED = 'Unauthorized';
export const ERROR_FORBIDDEN = 'Forbidden';
export const ERROR_NOT_FOUND = 'Not Found';
export const ERROR_CONFLICT = 'Conflict';
export const ERROR_GONE = 'Gone';
export const ERROR_INTERNAL_SERVER = 'Internal Server Error';
export const ERROR_TOO_MANY_REQUESTS = 'Too Many Requests';
export const MESSAGE_TEXT_EXPIRED = 'Texto da mensagem não está mais disponível';
export const ERROR_SERVICE_UNAVAILABLE = 'Service Unavailable';
export const MESSAGE_INTERNAL_ERROR = 'Erro interno';
export const MESSAGE_INVALID_SIGNATURE = 'Assinatura inválida';
export const MESSAGE_JSON_INVALID = 'JSON inválido';
export const MESSAGE_BODY_FIELD = 'body';
export const MESSAGE_DEFAULT_VALIDATION = 'Dados inválidos';
export const VALIDATION_ERROR_NAME = 'ValidationError';

export const ENV_AUTH_MODE = 'AUTH_MODE';
export const ENV_AWS_REGION = 'AWS_REGION';
export const ENV_AWS_ACCESS_KEY_ID = 'AWS_ACCESS_KEY_ID';
export const ENV_AWS_SECRET_ACCESS_KEY = 'AWS_SECRET_ACCESS_KEY';
export const ENV_DYNAMODB_ENDPOINT = 'DYNAMODB_ENDPOINT';
export const ENV_SQS_ENDPOINT = 'SQS_ENDPOINT';
export const ENV_JOBS_TABLE_NAME = 'JOBS_TABLE_NAME';
export const ENV_STATE_TABLE_NAME = 'STATE_TABLE_NAME';
export const ENV_API_KEYS_TABLE_NAME = 'API_KEYS_TABLE_NAME';
export const ENV_AUDIT_TABLE_NAME = 'AUDIT_TABLE_NAME';
export const ENV_OUTBOUND_QUEUE_URL = 'OUTBOUND_QUEUE_URL';
export const ENV_SEND_POLICY_ENABLED = 'SEND_POLICY_ENABLED';
export const ENV_SEND_POLICY_SHADOW = 'SEND_POLICY_SHADOW';
export const ENV_WEBHOOK_QUEUE_URL = 'WEBHOOK_QUEUE_URL';
export const ENV_WEBHOOK_DLQ_URL = 'WEBHOOK_DLQ_URL';
export const ENV_WEBHOOK_OUTBOX_MAX_ATTEMPTS = 'WEBHOOK_OUTBOX_MAX_ATTEMPTS';
export const ENV_WEBHOOK_OUTBOX_RETRY_BASE_SECONDS = 'WEBHOOK_OUTBOX_RETRY_BASE_SECONDS';
export const ENV_WEBHOOK_OUTBOX_RETRY_MAX_SECONDS = 'WEBHOOK_OUTBOX_RETRY_MAX_SECONDS';
export const ENV_WEBHOOK_OUTBOX_BATCH_LIMIT = 'WEBHOOK_OUTBOX_BATCH_LIMIT';
export const ENV_WEBHOOK_OUTBOX_MAX_PAGES = 'WEBHOOK_OUTBOX_MAX_PAGES';
export const ENV_DLQ_URL = 'DLQ_URL';
export const ENV_OUTBOUND_WORKER_FUNCTION_NAME = 'OUTBOUND_WORKER_FUNCTION_NAME';
export const ENV_ALARM_NAME_PREFIX = 'ALARM_NAME_PREFIX';
export const ENV_PAIRING_FUNCTION_NAME = 'PAIRING_FUNCTION_NAME';
export const ENV_QR_ACCESS_TOKEN = 'QR_ACCESS_TOKEN';
export const ENV_QR_SSM_PARAMETER_NAME = 'QR_SSM_PARAMETER_NAME';
export const ENV_LOCAL_ADMIN_TOKEN = 'LOCAL_ADMIN_TOKEN';
export const ENV_LOCAL_API_KEY = 'LOCAL_API_KEY';
export const ENV_LOCAL_MODE = 'LOCAL_MODE';
export const ENV_COGNITO_USER_POOL_ID = 'COGNITO_USER_POOL_ID';
export const ENV_COGNITO_CLIENT_ID = 'COGNITO_CLIENT_ID';
export const ENV_COGNITO_REGION = 'COGNITO_REGION';

export const AUTH_MODE_LOCAL = 'local';
export const AUTH_MODE_COGNITO = 'cognito';
export const DEFAULT_AUTH_MODE = AUTH_MODE_COGNITO;
export const DEFAULT_AWS_REGION = 'sa-east-1';
export const DEFAULT_COGNITO_REGION = DEFAULT_AWS_REGION;
export const DEFAULT_LOCAL_DYNAMODB_ENDPOINT = 'http://localhost:8000';
export const DEFAULT_LOCAL_SQS_ENDPOINT = 'http://localhost:9324';
export const LOCAL_AWS_ACCOUNT_ID = '000000000000';
export const LOCAL_AWS_ACCESS_KEY_ID = 'local';
export const LOCAL_AWS_SECRET_ACCESS_KEY = 'local';
export const DEFAULT_LOCAL_ADMIN_TOKEN = 'local-admin-token';
export const DEFAULT_LOCAL_API_KEY = 'wpp_local_dev_key';
export const LOCAL_ADMIN_USER_ID = 'local-admin';
export const LOCAL_ADMIN_EMAIL = 'local-admin@atlas.local';
export const LOCAL_API_KEY_NAME = 'Local development';
export const API_KEY_PERMISSION_READ = 'read';
export const API_KEY_PERMISSION_WRITE = 'write';
export const API_KEY_PERMISSIONS = [API_KEY_PERMISSION_READ, API_KEY_PERMISSION_WRITE] as const;
export const API_KEY_PREFIX_LENGTH = 12;
export const MAX_ACTIVE_API_KEYS = 20;
export const LAST_USED_THROTTLE_MS = 60_000;
export const API_KEY_NAME_MIN_LENGTH = 1;
export const API_KEY_NAME_MAX_LENGTH = 80;
export const API_KEY_EXPIRATION_MIN_DAYS = 1;
export const API_KEY_EXPIRATION_MAX_DAYS = 3650;
export const API_KEY_DEFAULT_EXPIRATION_DAYS = 90;
export const MILLISECONDS_PER_DAY = 86_400_000;
export const MILLISECONDS_PER_HOUR = 3_600_000;
export const VALIDATION_MESSAGE_API_KEY_NAME = 'Nome da API key inválido';
export const VALIDATION_MESSAGE_API_KEY_PERMISSION = 'Permissão da API key inválida';
export const VALIDATION_MESSAGE_API_KEY_EXPIRATION = 'Expiração da API key inválida';
export const API_KEY_TOKEN_PREFIX = 'wpp_';
export const API_KEY_RANDOM_BYTES = 32;
export const API_KEY_ENCODING = 'base64url';
export const HASH_ALGORITHM = 'sha256';
export const HEX_ENCODING = 'hex';

export const JOBS_TABLE_PREFIX = 'atlas-hub-wpp-connector-jobs';
export const STATE_TABLE_PREFIX = 'atlas-hub-wpp-connector-state';
export const API_KEYS_TABLE_PREFIX = 'atlas-hub-wpp-connector-api-keys';
export const AUDIT_TABLE_PREFIX = 'atlas-hub-wpp-connector-audit';
export const ENDPOINTS_TABLE_PREFIX = 'atlas-hub-wpp-connector-endpoints';
export const ENDPOINT_REQUESTS_TABLE_PREFIX = 'atlas-hub-wpp-connector-endpoint-requests';
export const OUTBOUND_QUEUE_PREFIX = 'atlas-hub-wpp-connector-outbound';
export const DLQ_QUEUE_PREFIX = 'atlas-hub-wpp-connector-outbound-dlq';
export const WEBHOOK_QUEUE_PREFIX = 'atlas-hub-wpp-connector-webhook';
export const WEBHOOK_DLQ_QUEUE_PREFIX = 'atlas-hub-wpp-connector-webhook-dlq';
export const QUEUE_FIFO_SUFFIX = '.fifo';
export const JOBS_STATUS_CREATED_AT_INDEX = 'status-createdAt-index';
export const JOBS_STATUS_UPDATED_AT_INDEX = 'status-updatedAt-index';
export const JOBS_PROVIDER_MESSAGE_ID_INDEX = 'providerMessageId-index';
export const API_KEYS_OWNER_CREATED_AT_INDEX = 'ownerId-createdAt-index';
export const AUDIT_ACTOR_CREATED_AT_INDEX = 'actorId-createdAt-index';

export const DYNAMODB_BILLING_MODE = 'PAY_PER_REQUEST';
export const DYNAMODB_TTL_ATTRIBUTE = 'ttl';
export const DYNAMODB_MAX_ATTEMPTS = 3;
export const SQS_MAX_ATTEMPTS = 3;
export const DYNAMODB_WAIT_MAX_SECONDS = 60;
export const SQS_VISIBILITY_TIMEOUT_SECONDS = 960;
export const SQS_MESSAGE_RETENTION_SECONDS = 345600;
export const SQS_MAX_RECEIVE_COUNT = 20;
export const SQS_FIFO_ATTRIBUTE = 'FifoQueue';
export const SQS_CONTENT_DEDUP_ATTRIBUTE = 'ContentBasedDeduplication';
export const SQS_VISIBILITY_ATTRIBUTE = 'VisibilityTimeout';
export const SQS_RETENTION_ATTRIBUTE = 'MessageRetentionPeriod';
export const SQS_REDRIVE_ATTRIBUTE = 'RedrivePolicy';
export const SQS_QUEUE_ARN_ATTRIBUTE = 'QueueArn';
export const SQS_TRUE = 'true';
export const SQS_FALSE = 'false';

export const MESSAGE_STATUS_QUEUED = 'QUEUED';
export const MESSAGE_STATUS_PROCESSING = 'PROCESSING';
export const MESSAGE_STATUS_SENDING = 'SENDING';
export const MESSAGE_STATUS_ACCEPTED = 'ACCEPTED';
export const MESSAGE_STATUS_SERVER_ACK = 'SERVER_ACK';
export const MESSAGE_STATUS_DELIVERED = 'DELIVERED';
export const MESSAGE_STATUS_READ = 'READ';
export const MESSAGE_STATUS_SENT = 'SENT';
export const MESSAGE_STATUS_RETRYING = 'RETRYING';
export const MESSAGE_STATUS_FAILED = 'FAILED';
export const MESSAGE_STATUS_INVALID_RECIPIENT = 'INVALID_RECIPIENT';
export const MESSAGE_STATUS_DELIVERY_UNKNOWN = 'DELIVERY_UNKNOWN';
export const MESSAGE_STATUS_UNKNOWN = 'UNKNOWN';
export const MESSAGE_STATUSES = [
  MESSAGE_STATUS_QUEUED,
  MESSAGE_STATUS_PROCESSING,
  MESSAGE_STATUS_SENDING,
  MESSAGE_STATUS_ACCEPTED,
  MESSAGE_STATUS_SERVER_ACK,
  MESSAGE_STATUS_DELIVERED,
  MESSAGE_STATUS_READ,
  MESSAGE_STATUS_SENT,
  MESSAGE_STATUS_RETRYING,
  MESSAGE_STATUS_FAILED,
  MESSAGE_STATUS_INVALID_RECIPIENT,
  MESSAGE_STATUS_DELIVERY_UNKNOWN,
  MESSAGE_STATUS_UNKNOWN,
] as const;
export const JOB_STATUS_FILTER_ALL = 'ALL';

export const MESSAGE_ACK_PENDING = 'PENDING';
export const MESSAGE_ACK_SERVER = 'SERVER_ACK';
export const MESSAGE_ACK_DELIVERY = 'DELIVERY_ACK';
export const MESSAGE_ACK_READ = 'READ';
export const MESSAGE_ACK_PLAYED = 'PLAYED';
export const MESSAGE_ACK_ERROR = 'ERROR';
export const MESSAGE_ACK_STATUSES = [
  MESSAGE_ACK_PENDING,
  MESSAGE_ACK_SERVER,
  MESSAGE_ACK_DELIVERY,
  MESSAGE_ACK_READ,
  MESSAGE_ACK_PLAYED,
  MESSAGE_ACK_ERROR,
] as const;

export const ACK_DRAIN_MS = 5_000;
export const ACK_LOOKUP_RETRY_DELAY_MS = 1_000;
export const ACK_LOOKUP_MAX_ATTEMPTS = 5;
export const PENDING_SEND_TTL_MS = 120_000;
export const DELIVERY_ACK_TIMEOUT_SECONDS = 1_800;
export const DELIVERY_ACK_TIMEOUT_CHECK_MINUTES = 5;
export const DELIVERY_ACK_TIMEOUT_BATCH_LIMIT = 100;
export const DELIVERY_ACK_MAX_PAGES = 10;

export const MESSAGE_TEXT_MIN_LENGTH = 1;
export const MESSAGE_TEXT_MAX_LENGTH = 4096;
export const MESSAGE_ID_MIN_LENGTH = 1;
export const IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;
export const MESSAGE_INITIAL_ATTEMPTS = 0;
export const MESSAGE_ATTEMPTS_INCREMENT = 1;
export const MESSAGE_TTL_SECONDS = 2_592_000;
export const MILLISECONDS_PER_SECOND = 1_000;
export const BASE64_ENCODING = 'base64';
export const UTF8_ENCODING = 'utf8';
export const IDEMPOTENCY_STATE_PK = 'IDEMPOTENCY';
export const KEY_SEPARATOR = '#';
export const MESSAGE_DEDUPE_SEPARATOR = '#';
export const OUTBOUND_MESSAGE_GROUP_ID = 'outbound';
export const SQS_WAIT_TIME_SECONDS = 20;
export const SQS_DLQ_PEEK_MAX_MESSAGES = 10;
export const SQS_RECEIVE_MAX_MESSAGES = 1;

export const STATE_ATTRIBUTE_PK = 'pk';
export const STATE_ATTRIBUTE_SK = 'sk';
export const STATE_ATTRIBUTE_TTL = 'ttl';
export const STATE_ATTRIBUTE_OWNER_ID = 'ownerId';
export const STATE_ATTRIBUTE_EXPIRES_AT = 'expiresAt';
export const STATE_ATTRIBUTE_CREATED_AT = 'createdAt';

export const VALIDATION_MESSAGE_TO = 'Telefone inválido';
export const VALIDATION_MESSAGE_TEXT = 'Texto inválido';
export const VALIDATION_MESSAGE_IDEMPOTENCY_KEY = 'Chave de idempotência inválida';
export const VALIDATION_MESSAGE_MESSAGE_ID = 'messageId inválido';
export const VALIDATION_MESSAGE_METADATA = 'Metadata inválida';
export const METADATA_MAX_DEPTH = 3;
export const METADATA_MAX_BYTES = 4096;
export const METADATA_FORBIDDEN_KEYS = [
  'token',
  'secret',
  'password',
  'apikey',
  'api_key',
  'authorization',
  'credential',
  'credentials',
] as const;

export const ADMIN_MASTER_GROUP = 'ADMIN_MASTER';
export const AUTH_TYPE_COGNITO = 'cognito';
export const AUTH_TYPE_TOKEN = 'token';
export const COGNITO_GROUPS_CLAIM = 'cognito:groups';
export const COGNITO_TOKEN_USE = 'id';
export const BEARER_PREFIX = 'bearer ';
export const AUTHORIZATION_HEADER = 'authorization';
export const ADMIN_PATH_PREFIX = 'admin/';
export const HTTP_METHOD_GET = 'GET';
export const HTTP_METHOD_HEAD = 'HEAD';
export const TRUE_VALUE = 'true';
export const FALSE_VALUE = 'false';
export const EMPTY_OBJECT = {};

export const STATE_PK_CONNECTION = 'CONNECTION';
export const STATE_SK_STATUS = 'status';
export const STATE_PK_PAIRING = 'PAIRING';
export const STATE_SK_QR = 'qr';
export const STATE_PK_LOCK = 'LOCK';
export const STATE_SK_SOCKET = 'socket';
export const STATE_PK_AUTH = 'AUTH';
export const STATE_SK_CREDS = 'creds';
export const STATE_SK_PAIRING = 'pairing';
export const STATE_SK_WORKER = 'worker';
export const AUTH_KEY_PREFIX = 'key';
export const AUTH_DATA_FIELD = 'data';
export const STATE_ATTRIBUTE_STATUS = 'status';
export const STATE_ATTRIBUTE_LAST_CONNECTED_AT = 'lastConnectedAt';
export const STATE_ATTRIBUTE_PAIRED_AT = 'pairedAt';
export const STATE_ATTRIBUTE_WARMUP_COMPLETED_AT = 'warmupCompletedAt';
export const STATE_ATTRIBUTE_RECONNECTED_AT = 'reconnectedAt';
export const STATE_ATTRIBUTE_PHONE = 'phone';
export const STATE_ATTRIBUTE_QR = 'qr';
export const STATE_ATTRIBUTE_UPDATED_AT = 'updatedAt';

export const CONNECTION_STATUS_UNPAIRED = 'UNPAIRED';
export const CONNECTION_STATUS_PAIRING = 'PAIRING';
export const CONNECTION_STATUS_PAIRED = 'PAIRED';
export const CONNECTION_STATUS_CONNECTED = 'CONNECTED';
export const CONNECTION_STATUS_LOGGED_OUT = 'LOGGED_OUT';
export const CONNECTION_STATUSES = [
  CONNECTION_STATUS_UNPAIRED,
  CONNECTION_STATUS_PAIRING,
  CONNECTION_STATUS_PAIRED,
  CONNECTION_STATUS_CONNECTED,
  CONNECTION_STATUS_LOGGED_OUT,
] as const;

export const AUDIT_TTL_SECONDS = 15_552_000;
export const AUDIT_ACTION_CONNECTION_DELETE = 'CONNECTION_DELETE';
export const AUDIT_ACTION_CONNECTION_PAIR = 'CONNECTION_PAIR';
export const AUDIT_ACTION_API_KEY_CREATE = 'API_KEY_CREATE';
export const AUDIT_ACTION_API_KEY_REVOKE = 'API_KEY_REVOKE';
export const AUDIT_ACTION_JOB_RESOLVE = 'JOB_RESOLVE';
export const AUDIT_ACTION_JOB_REQUEUE = 'JOB_REQUEUE';
export const AUDIT_ACTION_MESSAGE_REVEAL = 'MESSAGE_REVEAL';
export const AUDIT_ACTION_ENDPOINT_CREATE = 'ENDPOINT_CREATE';
export const AUDIT_ACTION_ENDPOINT_UPDATE = 'ENDPOINT_UPDATE';
export const AUDIT_ACTION_ENDPOINT_DELETE = 'ENDPOINT_DELETE';
export const AUDIT_ACTION_ENDPOINT_ROTATE_TOKEN = 'ENDPOINT_ROTATE_TOKEN';
export const AUDIT_ACTION_ENDPOINT_TEST = 'ENDPOINT_TEST';
export const AUDIT_ACTION_ENDPOINT_WEBHOOK_TEST = 'ENDPOINT_WEBHOOK_TEST';
export const AUDIT_ACTION_CONNECTION_LINK_CREATE = 'CONNECTION_LINK_CREATE';
export const AUDIT_ACTION_CONNECTION_LINK_REVOKE = 'CONNECTION_LINK_REVOKE';

export const STATE_PK_CONNECT_LINK = 'CONNECT_LINK';
export const CONNECT_LINK_TOKEN_PREFIX = 'cl_';
export const CONNECT_LINK_TOKEN_RANDOM_BYTES = 32;
export const CONNECT_LINK_TOKEN_ENCODING = 'base64url';
export const CONNECT_LINK_STATUS_PENDING = 'PENDING';
export const CONNECT_LINK_STATUS_USED = 'USED';
export const CONNECT_LINK_STATUS_EXPIRED = 'EXPIRED';
export const CONNECT_LINK_STATUS_REVOKED = 'REVOKED';
export const CONNECT_LINK_STATUSES = [
  CONNECT_LINK_STATUS_PENDING,
  CONNECT_LINK_STATUS_USED,
  CONNECT_LINK_STATUS_EXPIRED,
  CONNECT_LINK_STATUS_REVOKED,
] as const;
export const CONNECT_LINK_DEFAULT_EXPIRATION_HOURS = 24;
export const CONNECT_LINK_MIN_EXPIRATION_HOURS = 1;
export const CONNECT_LINK_MAX_EXPIRATION_HOURS = 168;
export const CONNECT_LINK_TTL_GRACE_SECONDS = 604_800;
export const CONNECT_LINK_RATE_LIMIT_PER_MINUTE = 60;
export const CONNECT_LINK_START_RATE_LIMIT_PER_MINUTE = 10;
export const CONNECT_LINK_RATE_LIMIT_WINDOW_SECONDS = 60;
export const CONNECT_LINK_RATE_LIMIT_PK_PREFIX = 'CONNECT_LINK_RATE#';
export const CONNECT_LINK_RATE_LIMIT_UNKNOWN_KEY = 'unknown';
export const CONNECT_LINK_MAX_LIST = 50;
export const CONNECT_LINK_ID_PATTERN = /^[a-f0-9]{64}$/;
export const CONNECT_LINK_TOKEN_PATTERN = /^cl_[A-Za-z0-9_-]{43}$/;
export const CONNECT_LINK_PATH_PREFIX = 'connect';
export const CONNECT_LINK_ATTRIBUTE_LINK_ID = 'linkId';
export const CONNECT_LINK_ATTRIBUTE_STATUS = 'status';
export const CONNECT_LINK_ATTRIBUTE_CREATED_BY = 'createdBy';
export const CONNECT_LINK_ATTRIBUTE_CREATED_BY_EMAIL = 'createdByEmail';
export const CONNECT_LINK_ATTRIBUTE_CREATED_AT = 'createdAt';
export const CONNECT_LINK_ATTRIBUTE_EXPIRES_AT = 'expiresAt';
export const CONNECT_LINK_ATTRIBUTE_EXPIRES_AT_EPOCH = 'expiresAtEpoch';
export const CONNECT_LINK_ATTRIBUTE_USED_AT = 'usedAt';
export const CONNECT_LINK_ATTRIBUTE_REVOKED_AT = 'revokedAt';
export const CONNECT_LINK_ATTRIBUTE_ALLOW_REPLACE = 'allowReplace';
export const CONNECT_LINK_NOT_FOUND_MESSAGE = 'Link de conexão não encontrado';
export const CONNECT_LINK_RATE_LIMIT_MESSAGE = 'Muitas tentativas. Tente novamente em instantes.';
export const CONNECT_LINK_ALREADY_PAIRED_MESSAGE =
  'Conexão já pareada. Apague a conexão atual antes de gerar um link.';

export const DEFAULT_LIST_LIMIT = 25;
export const MAX_LIST_LIMIT = 100;
export const TEXT_PREVIEW_LENGTH = 80;
export const RESOLUTION_SENT = 'SENT';
export const RESOLUTION_FAILED = 'FAILED';
export const JOB_RESOLUTIONS = [RESOLUTION_SENT, RESOLUTION_FAILED] as const;
export const PROVIDER_MESSAGE_ID_MAX_LENGTH = 128;
export const ERROR_CODE_MAX_LENGTH = 80;
export const ERROR_MESSAGE_MAX_LENGTH = 240;
export const MANUAL_PROVIDER_ID = 'manual';
export const MANUAL_ERROR_CODE = 'MANUAL_RESOLUTION';
export const MANUAL_ERROR_MESSAGE = 'Resolvido manualmente';

export const SQS_ATTRIBUTE_VISIBLE = 'ApproximateNumberOfMessages';
export const SQS_ATTRIBUTE_IN_FLIGHT = 'ApproximateNumberOfMessagesNotVisible';
export const SQS_ATTRIBUTE_DELAYED = 'ApproximateNumberOfMessagesDelayed';
export const QR_REFRESH_SECONDS = 3;
export const QR_SVG_TYPE = 'svg';
export const QR_SVG_WIDTH = 220;
export const QR_SVG_MARGIN = 1;
export const PAIRING_TIMEOUT_MS = 840_000;
export const PAIRING_STALE_MS = 120_000;
export const PAIRING_LOCK_TTL_SECONDS = 900;
export const SOCKET_LOCK_TTL_SECONDS = 900;
export const PAIRING_LOCK_OWNER = 'pairing-worker';
export const BAILEYS_LOG_LEVEL = 'warn';
export const BAILEYS_QUERY_TIMEOUT_MS = 60_000;
export const BAILEYS_CONNECT_TIMEOUT_MS = 60_000;
export const BAILEYS_KEEPALIVE_MS = 30_000;
export const BAILEYS_QR_TIMEOUT_MS = 60_000;
export const QR_TTL_MS = BAILEYS_QR_TIMEOUT_MS;
export const PAIRING_QR_GRACE_MS = 15_000;

export const HUMAN_TYPING_MIN_MS_PER_CHAR = 1_000;
export const HUMAN_TYPING_MAX_MS_PER_CHAR = 3_000;
export const HUMAN_TYPING_MAX_TOTAL_MS = 120_000;
export const HUMAN_COOLDOWN_MIN_MS = 90_000;
export const HUMAN_COOLDOWN_MAX_MS = 110_000;
export const PRESENCE_REFRESH_MS = 8_000;
export const READ_DELAY_MIN_MS = 1_500;
export const READ_DELAY_MAX_MS = 4_000;
export const MESSAGE_SYNC_WINDOW_MS = 3_000;
export const MAX_UNREAD_KEYS_PER_CHAT = 50;

export const STATE_PK_HEARTBEAT = 'HEARTBEAT';
export const STATE_PK_PACING = 'PACING';
export const STATE_PK_WORKER_HEALTH = 'WORKER_HEALTH';
export const SEND_POLICY_PK = 'SEND_POLICY';
export const SEND_POLICY_SK_CONNECTION = 'connection';
export const SEND_POLICY_SEND_COUNT_SK = 'send-count';
export const SEND_POLICY_SEND_COUNT_TTL_SECONDS = 31_536_000;
export const SEND_POLICY_WARMUP_COLD_MS = 1_800_000;
export const SEND_POLICY_WARMUP_RECONNECT_MS = 60_000;
export const SEND_POLICY_RAMP_DAY_1 = 20;
export const SEND_POLICY_RAMP_DAY_2 = 50;
export const SEND_POLICY_RAMP_DAY_3 = 100;
export const SEND_POLICY_RAMP_DAY_4_PLUS = 200;
export const SEND_POLICY_MAX_PER_MINUTE = 3;
export const SEND_POLICY_MAX_PER_HOUR = 20;
export const SEND_POLICY_MAX_PER_DAY = 200;
export const SEND_POLICY_COOLDOWN_MIN_MS = 45_000;
export const SEND_POLICY_COOLDOWN_MAX_MS = 300_000;
export const SEND_POLICY_COUNTER_MINUTE_TTL_SECONDS = 120;
export const SEND_POLICY_COUNTER_HOUR_TTL_SECONDS = 7_200;
export const SEND_POLICY_COUNTER_DAY_TTL_SECONDS = 172_800;
export const SEND_POLICY_COUNTER_MINUTE_MS = 60_000;
export const SEND_POLICY_COUNTER_HOUR_MS = 3_600_000;
export const SEND_POLICY_COUNTER_DAY_MS = 86_400_000;
export const STATE_SK_OUTBOUND = 'outbound';
export const STATE_SK_WORKER_HEALTH_SUMMARY = 'summary';
export const STATE_ATTRIBUTE_NEXT_ALLOWED_AT = 'nextAllowedAt';
export const STATE_ATTRIBUTE_HEARTBEAT_AT = 'heartbeatAt';
export const HEARTBEAT_TTL_SECONDS = 300;
export const WORKER_LOCK_OWNER = 'wpp-worker';
export const WORKER_DAEMON_OWNER_PREFIX = 'wpp-worker-daemon';
export const WORKER_LOCK_TTL_SECONDS = 960;
export const WORKER_LOCK_RETRY_SECONDS = 60;

export const WHATSAPP_JID_SUFFIX = '@s.whatsapp.net';
export const WHATSAPP_GROUP_JID_SUFFIX = '@g.us';
export const DIGITS_PATTERN = /\D/g;
export const EMPTY_MESSAGE_ID = 'provider-message-id-empty';

export const ENV_ENDPOINTS_TABLE_NAME = 'ENDPOINTS_TABLE_NAME';
export const ENV_ENDPOINT_REQUESTS_TABLE_NAME = 'ENDPOINT_REQUESTS_TABLE_NAME';
export const ENDPOINT_TOKEN_PREFIX = 'ep_';
export const ENDPOINT_TOKEN_RANDOM_BYTES = 32;
export const ENDPOINT_TOKEN_PREFIX_LENGTH = 12;
export const ENDPOINT_NAME_MIN_LENGTH = 2;
export const ENDPOINT_NAME_MAX_LENGTH = 80;
export const ENDPOINT_SLUG_MIN_LENGTH = 3;
export const ENDPOINT_SLUG_MAX_LENGTH = 64;
export const ENDPOINT_MAX_PER_ENVIRONMENT = 50;
export const ENDPOINT_MAX_REQUIRED_PATHS = 20;
export const ENDPOINT_MAX_CONDITIONS = 20;
export const ENDPOINT_PATH_MAX_LENGTH = 256;
export const ENDPOINT_TEXT_MAX_LENGTH = 4096;
export const ENDPOINT_BODY_MAX_BYTES = 65_536;
export const ENDPOINT_RATE_LIMIT_DEFAULT_PER_MINUTE = 60;
export const ENDPOINT_RATE_LIMIT_MAX_PER_MINUTE = 600;
export const ENDPOINT_RATE_LIMIT_MIN_PER_MINUTE = 1;
export const ENDPOINT_RATE_LIMIT_WINDOW_SECONDS = 120;
export const ENDPOINT_REQUEST_TTL_SECONDS = 2_592_000;
export const ENDPOINT_DEFAULT_COUNTRY_CODE = '55';
export const ENDPOINT_REQUEST_LIMIT_DEFAULT = 20;
export const ENDPOINT_REQUEST_LIMIT_MAX = 50;
export const ENDPOINT_PK_PREFIX = 'ENDPOINT#';
export const ENDPOINT_SK = 'ENDPOINT';
export const ENDPOINT_SLUG_PK_PREFIX = 'SLUG#';
export const ENDPOINT_SLUG_SK = 'SLUG';
export const ENDPOINT_RATE_LIMIT_PK_PREFIX = 'RATE#';
export const ENDPOINT_TOKEN_HEADER = 'authorization';
export const ENDPOINT_BEARER_PREFIX = 'bearer ';
export const ENDPOINT_REQUEST_STATUS_QUEUED = 'QUEUED';
export const ENDPOINT_REQUEST_STATUS_DUPLICATE = 'DUPLICATE';
export const ENDPOINT_REQUEST_STATUS_IGNORED = 'IGNORED';
export const ENDPOINT_REQUEST_STATUS_REJECTED = 'REJECTED';
export const ENDPOINT_REQUEST_STATUS_ERROR = 'ERROR';
export const ENDPOINT_MESSAGE_STATUS_MISSING = 'MISSING';
export const ENDPOINT_IDEMPOTENCY_HEADER = 'x-idempotency-key';
export const ENDPOINT_OPERATOR_EQUALS = 'equals';
export const ENDPOINT_OPERATOR_NOT_EQUALS = 'notEquals';
export const ENDPOINT_OPERATOR_EXISTS = 'exists';
export const ENDPOINT_OPERATOR_NOT_EXISTS = 'notExists';
export const ENDPOINT_OPERATORS = [
  ENDPOINT_OPERATOR_EQUALS,
  ENDPOINT_OPERATOR_NOT_EQUALS,
  ENDPOINT_OPERATOR_EXISTS,
  ENDPOINT_OPERATOR_NOT_EXISTS,
] as const;
export const ENDPOINT_RESERVED_SLUGS = [
  'admin',
  'hooks',
  'health',
  'messages',
  'connection',
] as const;
export const ENDPOINT_PATH_PATTERN = /^(body|headers|query|endpoint|now|env)(\.[A-Za-z0-9_-]+)*$/;
export const ENDPOINT_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;
export const ENDPOINT_FORBIDDEN_HEADER_PATHS = [
  'authorization',
  'cookie',
  'x-endpoint-token',
] as const;
export const ENDPOINT_TEMPLATE_PATTERN = /\{\{\s*([^}]+?)\s*\}\}/g;
export const ENDPOINT_IDEMPOTENCY_API_KEY_PREFIX = 'endpoint:';
export const ENDPOINT_PATH_ROOT_BODY = 'body';
export const ENDPOINT_PATH_ROOT_ENV = 'env';
export const ENDPOINT_PATH_ROOT_HEADERS = 'headers';
export const ENDPOINT_PATH_ROOT_QUERY = 'query';
export const ENDPOINT_VARIANT_MAX = 20;
export const ENDPOINT_VARIANT_ID_MAX_LENGTH = 64;
export const ENDPOINT_VARIANT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const ENDPOINT_VARIANT_WEIGHT_MIN = 1;
export const ENDPOINT_VARIANT_WEIGHT_MAX = 1000;
export const ENDPOINT_VARIANT_DEFAULT_WEIGHT = 1;
export const ENDPOINT_SELECTION_STRATEGY_FIXED = 'fixed';
export const ENDPOINT_SELECTION_STRATEGY_RANDOM = 'random';
export const ENDPOINT_SELECTION_STRATEGY_WEIGHTED = 'weighted';
export const ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW = 'time_window';
export const ENDPOINT_SELECTION_STRATEGY_ROUND_ROBIN = 'round_robin';
export const ENDPOINT_SELECTION_STRATEGIES = [
  ENDPOINT_SELECTION_STRATEGY_FIXED,
  ENDPOINT_SELECTION_STRATEGY_RANDOM,
  ENDPOINT_SELECTION_STRATEGY_WEIGHTED,
  ENDPOINT_SELECTION_STRATEGY_TIME_WINDOW,
  ENDPOINT_SELECTION_STRATEGY_ROUND_ROBIN,
] as const;
export const ENDPOINT_SELECTION_DEFAULT_TIMEZONE = 'America/Sao_Paulo';
export const ENDPOINT_VARIANT_SCHEDULE_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const ENDPOINT_VARIANT_DAY_MIN = 1;
export const ENDPOINT_VARIANT_DAY_MAX = 7;
export const ENDPOINT_VARIANT_COUNTER_PK_PREFIX = 'ENDPOINT_VARIANT_COUNTER#';
export const ENDPOINT_VARIANT_COUNTER_SK = 'counter';
export const ENDPOINT_VARIANT_COUNTER_TTL_SECONDS = 31_536_000;
export const ENDPOINT_VARIANT_NO_ENABLED = 'ENDPOINT_VARIANT_NO_ENABLED';
export const ENDPOINT_VARIANT_NO_MATCHING = 'ENDPOINT_VARIANT_NO_MATCHING';
export const ENDPOINT_VARIANT_SELECTION_MISSING = 'ENDPOINT_VARIANT_SELECTION_MISSING';
export const ENDPOINT_TEXT_MISSING = 'ENDPOINT_TEXT_MISSING';
export const ENDPOINT_ENV_MAX = 50;
export const ENDPOINT_ENV_KEY_MAX_LENGTH = 64;
export const ENDPOINT_ENV_VALUE_MAX_LENGTH = 4096;
export const ENDPOINT_ENV_MAX_DEPTH = 5;
export const ENDPOINT_MAX_WEBHOOKS = 5;
export const ENDPOINT_WEBHOOK_SECRET_MIN_LENGTH = 16;
export const ENDPOINT_WEBHOOK_SECRET_MAX_LENGTH = 256;
export const ENDPOINT_WEBHOOK_URL_MAX_LENGTH = 2048;
export const ENDPOINT_WEBHOOK_EVENT_ACCEPTED = 'message.accepted';
export const ENDPOINT_WEBHOOK_EVENT_DELIVERED = 'message.delivered';
export const ENDPOINT_WEBHOOK_EVENT_READ = 'message.read';
export const ENDPOINT_WEBHOOK_EVENT_SENT = 'message.sent';
export const ENDPOINT_WEBHOOK_EVENT_FAILED = 'message.failed';
export const ENDPOINT_WEBHOOK_EVENT_RECEIVED = 'message.received';
export const ENDPOINT_WEBHOOK_EVENTS = [
  ENDPOINT_WEBHOOK_EVENT_ACCEPTED,
  ENDPOINT_WEBHOOK_EVENT_DELIVERED,
  ENDPOINT_WEBHOOK_EVENT_READ,
  ENDPOINT_WEBHOOK_EVENT_SENT,
  ENDPOINT_WEBHOOK_EVENT_FAILED,
  ENDPOINT_WEBHOOK_EVENT_RECEIVED,
] as const;
export const ENDPOINT_WEBHOOK_HEADER_EVENT = 'X-WPP-Event';
export const ENDPOINT_WEBHOOK_HEADER_DELIVERY = 'X-WPP-Delivery';
export const ENDPOINT_WEBHOOK_HEADER_WEBHOOK_ID = 'X-WPP-Webhook-Id';
export const ENDPOINT_WEBHOOK_HEADER_TIMESTAMP = 'X-WPP-Timestamp';
export const ENDPOINT_WEBHOOK_HEADER_INTERNAL_EVENT = 'X-WPP-Webhook-Event';
export const WEBHOOK_DELIVERY_TIMEOUT_MS = 10_000;
export const WEBHOOK_MAX_RECEIVE_COUNT = 10;
export const OUTBOUND_MAX_ATTEMPTS = 20;
export const MESSAGE_ORIGIN_ENDPOINT = 'endpoint';
export const MESSAGE_ORIGIN_WEBHOOK = 'webhook';
export const WEBHOOK_STATUS_LABEL_ACCEPTED =
  'Mensagem aceita pelo WhatsApp; aguardando confirmação de entrega';
export const WEBHOOK_STATUS_LABEL_DELIVERED = 'Mensagem entregue ao destinatário';
export const WEBHOOK_STATUS_LABEL_READ = 'Mensagem lida pelo destinatário';
export const WEBHOOK_STATUS_LABEL_SERVER_ACK =
  'Mensagem recebida pelo servidor do WhatsApp; aguardando entrega';
export const WEBHOOK_STATUS_LABEL_INVALID_RECIPIENT = 'Número não está no WhatsApp';
export const WEBHOOK_STATUS_LABEL_DELIVERY_UNKNOWN =
  'Mensagem aceita, mas a entrega não foi confirmada';
export const WEBHOOK_STATUS_LABEL_SENT = WEBHOOK_STATUS_LABEL_ACCEPTED;
export const WEBHOOK_STATUS_LABEL_FAILED = 'Falha no envio';
export const WEBHOOK_STATUS_LABEL_RECEIVED = 'Mensagem recebida do contato';
export const WEBHOOK_STATUS_RECEIVED = 'RECEIVED';
export const WEBHOOK_DIRECTION_INBOUND = 'inbound';
export const INBOUND_CONTACT_ROUTE_PK = 'INBOUND_CONTACT_ROUTE';
export const INBOUND_CONTACT_ROUTE_TTL_SECONDS = 15_552_000;
export const INBOUND_DEDUPE_PK = 'INBOUND_MESSAGE_DEDUPE';
export const INBOUND_DEDUPE_TTL_SECONDS = MESSAGE_TTL_SECONDS;
export const CONTACT_DIGITS_MIN_LENGTH = 8;
export const CONTACT_DIGITS_MAX_LENGTH = 15;

export const MESSAGE_ERROR_INVALID_RECIPIENT = 'INVALID_RECIPIENT';
export const MESSAGE_ERROR_INVALID_RECIPIENT_MESSAGE = 'Número não está no WhatsApp';
export const MESSAGE_ERROR_DELIVERY_FAILED = 'DELIVERY_FAILED';
export const MESSAGE_ERROR_DELIVERY_FAILED_MESSAGE = 'WhatsApp reportou erro de entrega';
export const MESSAGE_ERROR_DELIVERY_UNKNOWN = 'DELIVERY_UNKNOWN';
export const MESSAGE_ERROR_DELIVERY_UNKNOWN_MESSAGE =
  'Mensagem aceita, mas a entrega não foi confirmada';
export const WEBHOOK_LEAD_NAME_FALLBACK = 'Lead sem nome';
export const WEBHOOK_OUTCOME_SUCCESS = 'success';
export const WEBHOOK_OUTCOME_RETRY = 'retry';
export const WEBHOOK_OUTCOME_PERMANENT = 'permanent';
export const WEBHOOK_OUTBOX_PK = 'WEBHOOK_OUTBOX';
export const WEBHOOK_OUTBOX_FAILED_PK = 'WEBHOOK_OUTBOX_FAILED';
export const WEBHOOK_OUTBOX_INDEX_NAME = 'outboxStatus-nextAttemptAt-index';
export const WEBHOOK_OUTBOX_PARTITION_ATTRIBUTE = 'outboxStatus';
export const WEBHOOK_OUTBOX_RANGE_ATTRIBUTE = 'outboxNextAttemptAt';
export const WEBHOOK_OUTBOX_PERSIST_MAX_ATTEMPTS = 3;
export const WEBHOOK_OUTBOX_PERSIST_RETRY_BASE_MS = 100;
export const WEBHOOK_OUTBOX_STATUS_PENDING = 'PENDING';
export const WEBHOOK_OUTBOX_STATUS_FAILED = 'FAILED';
export const WEBHOOK_OUTBOX_DEFAULT_MAX_ATTEMPTS = 20;
export const WEBHOOK_OUTBOX_DEFAULT_RETRY_BASE_SECONDS = 30;
export const WEBHOOK_OUTBOX_DEFAULT_RETRY_MAX_SECONDS = 3600;
export const WEBHOOK_OUTBOX_DEFAULT_BATCH_LIMIT = 100;
export const WEBHOOK_OUTBOX_DEFAULT_MAX_PAGES = 10;
export const WEBHOOK_OUTBOX_TTL_SECONDS = MESSAGE_TTL_SECONDS;
export const WEBHOOK_ERROR_CODE_IDEMPOTENCY_IN_PROGRESS = 'IDEMPOTENCY_IN_PROGRESS';
export const WEBHOOK_ERROR_CODE_IDEMPOTENCY_KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED';
export const WEBHOOK_HTTP_RESPONSE_BODY_LIMIT = 2048;
export const ENDPOINT_WEBHOOK_FIELD_URL = 'url';
export const ENDPOINT_WEBHOOK_FIELD_EVENTS = 'events';
export const ENDPOINT_FIELD_WEBHOOKS = 'webhooks';
export const HTTP_SUCCESS_MIN = 200;
export const HTTP_SUCCESS_MAX_EXCLUSIVE = 300;
export const ENDPOINT_ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
export const ENDPOINT_PATH_ROOT_ENDPOINT = 'endpoint';
export const ENDPOINT_PATH_ROOT_NOW = 'now';
export const ENDPOINT_PATH_SEPARATOR = '.';
export const ENDPOINT_DEFAULT_COUNTRY_PREFIX = '+';
export const ENDPOINT_PHONE_MIN_DIGITS = 12;
export const ENDPOINT_PHONE_MAX_DIGITS = 13;
export const ENDPOINT_TEMPLATE_MISSING = 'MISSING_TEMPLATE_VALUE';
export const ENDPOINT_INVALID_PHONE = 'INVALID_PHONE';
export const ENDPOINT_INVALID_METADATA = 'INVALID_METADATA';
export const ENDPOINT_RATE_LIMITED = 'RATE_LIMITED';
export const ENDPOINT_REJECTED = 'ENDPOINT_REJECTED';
export const ENDPOINT_IGNORED = 'ENDPOINT_IGNORED';
export const ENDPOINT_TOKEN_INVALID = 'ENDPOINT_TOKEN_INVALID';
export const ENDPOINT_NOT_FOUND = 'ENDPOINT_NOT_FOUND';
export const ENDPOINT_DISABLED = 'ENDPOINT_DISABLED';
export const ENDPOINT_EXISTS = 'ENDPOINT_EXISTS';
export const ENDPOINT_LIMIT_REACHED = 'ENDPOINT_LIMIT_REACHED';
export const ENDPOINT_QUEUE_FAILED = 'ENDPOINT_QUEUE_FAILED';
export const ENDPOINT_TEST_NOT_SENT = 'ENDPOINT_TEST_NOT_SENT';
