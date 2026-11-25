export interface ScanDiagnosticContext {
  originalStatus?: number;
  originalResponse?: string;
  originalError?: unknown;
}

export interface DiagnosticResult {
  endpoint: string;
  reachable: boolean;
  status: number | null;
  statusCategory: '2xx' | '4xx' | '5xx' | 'network_error';
  serverErrorCode: string | null;
  serverMessage: string | null;
  rawBody: string;
  diagnosis: string;
  latencyMs: number;
}

export function parseSafeJson(rawText: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function classifyStatus(status: number): '2xx' | '4xx' | '5xx' {
  if (status >= 500) return '5xx';
  if (status >= 400) return '4xx';
  return '2xx';
}

function buildDiagnosis(status: number, errorCode: string | null, message: string | null): string {
  if (status >= 500) {
    if (status === 503 || errorCode === 'API_KEY_MISSING') {
      return `HTTP ${status} (5xx): Server is missing GEMINI_API_KEY in environment / Settings > Secrets.`;
    }
    if (status === 502 || errorCode === 'MODEL_UNAVAILABLE') {
      return `HTTP ${status} (5xx): Upstream Gemini model or gateway failed to respond.`;
    }
    return `HTTP ${status} (5xx): Server-side failure (${errorCode || 'INTERNAL_ERROR'}) — ${message || 'check server logs.'}`;
  }

  if (status >= 400) {
    if (status === 400) {
      return `HTTP 400 (4xx): Bad request or image payload rejected (${errorCode || 'BAD_REQUEST'}).`;
    }
    if (status === 401 || status === 403 || errorCode === 'API_KEY_ERROR') {
      return `HTTP ${status} (4xx): Gemini API key permission denied or invalid in Settings > Secrets.`;
    }
    if (status === 404) {
      return 'HTTP 404 (4xx): /api/scan-label route was not found on the server.';
    }
    if (status === 413) {
      return 'HTTP 413 (4xx): Uploaded image payload exceeded server body size limit.';
    }
    if (status === 422 || errorCode === 'UNREADABLE_IMAGE') {
      return 'HTTP 422 (4xx): Endpoint is healthy; Gemini rejected the image as blurry, dark, or non-food.';
    }
    if (status === 429 || errorCode === 'QUOTA_EXCEEDED') {
      return 'HTTP 429 (4xx): Gemini API rate limit or quota exceeded.';
    }
    return `HTTP ${status} (4xx): Client/request error (${errorCode || 'CLIENT_ERROR'}).`;
  }

  return 'HTTP 2xx: /api/scan-label connectivity test succeeded; failure may be specific to the original photo.';
}

export async function runScanEndpointDiagnostic(
  context: ScanDiagnosticContext = {}
): Promise<DiagnosticResult> {
  const endpoint = '/api/scan-label';
  const startedAt = performance.now();

  console.group('[SmartPack API Diagnostic] Diagnosing /api/scan-label failure');
  if (context.originalStatus !== undefined) {
    console.warn('Original failed HTTP status:', context.originalStatus);
  }
  if (context.originalResponse !== undefined) {
    console.warn('Original server response:', context.originalResponse);
  }
  if (context.originalError !== undefined) {
    console.warn('Original client exception:', context.originalError);
  }

  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const latencyMs = Math.round(performance.now() - startedAt);
    const rawBody = await res.text();
    const healthData = parseSafeJson(rawBody);
    const origParsed = context.originalResponse
      ? parseSafeJson(context.originalResponse)
      : null;

    const effectiveStatus = context.originalStatus ?? res.status;
    const statusCategory = classifyStatus(effectiveStatus);
    const serverErrorCode =
      origParsed && typeof origParsed.error === 'string' ? origParsed.error : null;
    const serverMessage =
      origParsed && typeof origParsed.message === 'string' ? origParsed.message : null;
    const diagnosis = buildDiagnosis(effectiveStatus, serverErrorCode, serverMessage);

    const report: DiagnosticResult = {
      endpoint,
      reachable: res.ok,
      status: effectiveStatus,
      statusCategory,
      serverErrorCode,
      serverMessage,
      rawBody: context.originalResponse || rawBody,
      diagnosis,
      latencyMs,
    };

    console.log('Health check:', healthData ?? rawBody);
    console.log('Diagnostic report:', report);
    console.groupEnd();
    return report;
  } catch (networkErr) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const report: DiagnosticResult = {
      endpoint,
      reachable: false,
      status: null,
      statusCategory: 'network_error',
      serverErrorCode: 'NETWORK_UNREACHABLE',
      serverMessage:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
      rawBody: '',
      diagnosis:
        'Network error: Could not reach /api/health (dev server offline or connection interrupted).',
      latencyMs,
    };
    console.error('[Network Connectivity Failure]', report);
    console.groupEnd();
    return report;
  }
}

export async function runPersonalAiDiagnostic(
  context: ScanDiagnosticContext = {}
): Promise<DiagnosticResult> {
  const endpoint = '/api/personal-alternatives';
  const startedAt = performance.now();

  console.group('[SmartPack API Diagnostic] Diagnosing Personal AI failure');
  if (context.originalStatus !== undefined) {
    console.warn('Original failed HTTP status:', context.originalStatus);
  }
  if (context.originalResponse !== undefined) {
    console.warn('Original server response:', context.originalResponse);
  }
  if (context.originalError !== undefined) {
    console.warn('Original client exception:', context.originalError);
  }

  try {
    const healthRes = await fetch('/api/health', { cache: 'no-store' });
    const latencyMs = Math.round(performance.now() - startedAt);
    const healthRaw = await healthRes.text();
    const healthParsed = parseSafeJson(healthRaw);
    const origParsed = context.originalResponse
      ? parseSafeJson(context.originalResponse)
      : null;

    const effectiveStatus = context.originalStatus ?? healthRes.status;
    const statusCategory = classifyStatus(effectiveStatus);
    const serverErrorCode =
      origParsed && typeof origParsed.error === 'string' ? origParsed.error : null;
    const serverMessage =
      origParsed && typeof origParsed.message === 'string' ? origParsed.message : null;
    const diagnosis = buildDiagnosis(effectiveStatus, serverErrorCode, serverMessage);

    const report: DiagnosticResult = {
      endpoint,
      reachable: healthRes.ok,
      status: effectiveStatus,
      statusCategory,
      serverErrorCode,
      serverMessage,
      rawBody: context.originalResponse || healthRaw,
      diagnosis,
      latencyMs,
    };

    console.log('Health check:', healthParsed ?? healthRaw);
    console.log('Personal AI diagnostic report:', report);
    console.groupEnd();
    return report;
  } catch (networkErr) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const report: DiagnosticResult = {
      endpoint,
      reachable: false,
      status: null,
      statusCategory: 'network_error',
      serverErrorCode: 'NETWORK_UNREACHABLE',
      serverMessage:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
      rawBody: '',
      diagnosis:
        'Network error: Could not reach Personal AI (server offline, restarting, or proxy timeout).',
      latencyMs,
    };
    console.error('[Personal AI Network Failure]', report);
    console.groupEnd();
    return report;
  }
}
