const failures = {
  BAD_REQUEST: [400, 'Invalid request'],
  UNAUTHORIZED: [401, 'Authentication required'],
  FORBIDDEN: [403, 'Permission denied'],
  PROFILE_INELIGIBLE: [403, 'Activate a wallet to edit your profile'],
  NOT_FOUND: [404, 'Resource not found'],
  METHOD_NOT_ALLOWED: [405, 'Method not allowed'],
  CONFLICT: [409, 'State conflict'],
  PAYLOAD_TOO_LARGE: [413, 'Request body is too large'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Expected application/json'],
  LEGACY_PIN_REQUIRED: [409, 'Original PIN or confirmed replacement required'],
  INVALID_PIN: [422, 'Activation PIN did not match'],
  RATE_LIMITED: [429, 'Too many requests'],
  INTERNAL: [500, 'Internal server error'],
  UNAVAILABLE: [503, 'Required service temporarily unavailable'],
} as const;

export class ApiError extends Error {
  constructor(readonly code: keyof typeof failures, readonly retryAfterSeconds?: number) {
    super(failures[code][1]);
  }
}

const secureHeaders = {
  'Cache-Control': 'no-store',
  'Strict-Transport-Security': 'max-age=86400',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export function success(data: object) {
  return Response.json({ success: true, data }, { headers: secureHeaders });
}

export function failure(code: keyof typeof failures, options: { allowedMethod?: string; retryAfterSeconds?: number } = {}) {
  const [status, message] = failures[code];
  const headers = new Headers(secureHeaders);
  if (status === 401) headers.set('WWW-Authenticate', 'Bearer');
  if (status === 405) headers.set('Allow', options.allowedMethod ?? 'GET');
  if (status === 429 && options.retryAfterSeconds) headers.set('Retry-After', String(options.retryAfterSeconds));
  return Response.json({ success: false, error: { code, message } }, { status, headers });
}
