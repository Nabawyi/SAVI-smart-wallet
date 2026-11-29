export type Value =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Fields } };

export type Fields = Record<string, Value>;

export function encodeValue(value: unknown, timestamp = false): Value {
  if (value === null) return { nullValue: null };
  if (timestamp) {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('invalid_timestamp');
    return { timestampValue: new Date(value).toISOString() };
  }
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) throw new Error('invalid_integer');
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map((entry) => encodeValue(entry)) } };
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, encodeValue(entry)])) } };
  }
  throw new Error('invalid_firestore_value');
}

function decodeValue(value: Value): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) {
    const number = Number(value.integerValue);
    if (!Number.isSafeInteger(number)) throw new Error('invalid_integer');
    return number;
  }
  if ('doubleValue' in value) return value.doubleValue;
  if ('arrayValue' in value) return value.arrayValue.values?.map(decodeValue) ?? [];
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  throw new Error('invalid_firestore_value');
}

export function decodeFields(fields?: Fields) {
  return Object.fromEntries(Object.entries(fields ?? {}).map(([key, value]) => [key, decodeValue(value)]));
}
