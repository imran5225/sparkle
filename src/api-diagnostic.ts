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

// Minimal 1x1 PNG probe payload to verify /api/scan-label reachability and server config
const PROBE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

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

  console.group('[SmartPack API Diagnostic] Testing /api/scan-label connectivity');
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
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: PROBE_PNG_DATA_URL,
        profiles: ['None'],
        language: 'English',
      }),
    });

    const latencyMs = Math.round(performance.now() - startedAt);
    const rawBody = await res.text();
    const parsed = parseSafeJson(rawBody);
    const statusCategory = classifyStatus(res.status);
    const serverErrorCode =
      parsed && typeof parsed.error === 'string' ? parsed.error : null;
    const serverMessage =
      parsed && typeof parsed.message === 'string' ? parsed.message : null;
    const diagnosis = buildDiagnosis(res.status, serverErrorCode, serverMessage);

    const report: DiagnosticResult = {
      endpoint,
      reachable: true,
      status: res.status,
      statusCategory,
      serverErrorCode,
      serverMessage,
      rawBody,
      diagnosis,
      latencyMs,
    };

    if (statusCategory === '5xx') {
      console.error('[5xx Server Error Detected]', report);
    } else if (statusCategory === '4xx') {
      console.warn('[4xx Client/API Error Detected]', report);
    } else {
      console.info('[2xx Connectivity OK]', report);
    }
    console.log('Precise server response body:', rawBody);
    console.log('Diagnosis:', diagnosis);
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
        'Network error: Could not reach /api/scan-label (dev server offline, CORS, or connection interrupted).',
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

  console.group('[SmartPack API Diagnostic] Testing Personal AI connectivity');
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
    const healthRes = await fetch('/api/health');
    const healthRaw = await healthRes.text();
    const healthParsed = parseSafeJson(healthRaw);
    console.log('/api/health check:', {
      status: healthRes.status,
      body: healthParsed ?? healthRaw,
    });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const latencyMs = Math.round(performance.now() - startedAt);
    const rawBody = await res.text();
    const parsed = parseSafeJson(rawBody);
    const statusCategory = classifyStatus(res.status);
    const serverErrorCode =
      parsed && typeof parsed.error === 'string' ? parsed.error : null;
    const serverMessage =
      parsed && typeof parsed.message === 'string' ? parsed.message : null;

    let diagnosis: string;
    if (res.status === 503 || serverErrorCode === 'API_KEY_MISSING') {
      diagnosis = `HTTP ${res.status} (5xx): Server is missing GEMINI_API_KEY in Settings > Secrets.`;
    } else if (res.status === 400 && serverErrorCode === 'INVALID_PRODUCT') {
      diagnosis = 'HTTP 400 (expected for empty probe): /api/personal-alternatives route is reachable and GEMINI_API_KEY is configured.';
    } else if (res.status === 404) {
      diagnosis = 'HTTP 404: /api/personal-alternatives route not found (dev server may need restart).';
    } else if (!parsed) {
      diagnosis = `HTTP ${res.status}: Server returned non-JSON response (${rawBody.slice(0, 120)}).`;
    } else {
      diagnosis = buildDiagnosis(res.status, serverErrorCode, serverMessage);
    }

    const report: DiagnosticResult = {
      endpoint,
      reachable: true,
      status: res.status,
      statusCategory,
      serverErrorCode,
      serverMessage,
      rawBody,
      diagnosis,
      latencyMs,
    };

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
        'Network error: Could not reach /api/personal-alternatives (server offline, restarting, or proxy timeout).',
      latencyMs,
    };
    console.error('[Personal AI Network Failure]', report);
    console.groupEnd();
    return report;
  }
}
