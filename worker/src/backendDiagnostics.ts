type Operation = 'firebase_project_config' | 'service_account_config' | 'firebase_certificates'
  | 'account_lookup' | 'firebase_certificate_import' | 'oauth_key_import' | 'oauth_assertion' | 'oauth_token' | 'firestore';

type Code = 'MISSING_CONFIG' | 'INVALID_CONFIG' | 'REQUEST_FAILED' | 'REQUEST_TIMEOUT'
  | 'UNEXPECTED_REDIRECT' | 'UPSTREAM_HTTP_ERROR' | 'INVALID_RESPONSE' | 'KEY_IMPORT_FAILED' | 'SIGNING_FAILED';

const providerCodes = new Set([
  'UNAUTHENTICATED', 'PERMISSION_DENIED', 'NOT_FOUND', 'FAILED_PRECONDITION',
  'RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'SERVICE_DISABLED', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  'IAM_PERMISSION_DENIED', 'invalid_grant', 'invalid_client', 'unauthorized_client',
  'invalid_scope', 'invalid_request', 'access_denied',
]);

export class BackendUnavailable extends Error {
  readonly diagnostic: { operation: Operation; code: Code; upstreamStatus?: number; providerCode?: string };

  constructor(operation: Operation, code: Code, upstreamStatus?: number, providerCode?: unknown) {
    super(code);
    this.diagnostic = { operation, code, upstreamStatus };
    if (typeof providerCode === 'string' && providerCodes.has(providerCode)) {
      this.diagnostic.providerCode = providerCode;
    }
  }
}

export async function fetchUpstream(
  operation: Operation, request: typeof fetch, url: string, options: Omit<RequestInit, 'redirect'>,
) {
  let response: Response;
  try {
    // Workers only supports manual and follow. Reject redirects without forwarding sensitive headers or bodies.
    response = await request(url, { ...options, redirect: 'manual' });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new BackendUnavailable(operation, timeout ? 'REQUEST_TIMEOUT' : 'REQUEST_FAILED');
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => {});
    throw new BackendUnavailable(operation, 'UNEXPECTED_REDIRECT', response.status);
  }
  return response;
}
