const levels = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const configuredLevel = (process.env.LOG_LEVEL || (
  process.env.NODE_ENV === 'production' ? 'info' : 'debug'
)).trim().toLowerCase();

if (!Object.prototype.hasOwnProperty.call(levels, configuredLevel)) {
  throw new Error('LOG_LEVEL must be one of: debug, info, warn, error');
}

const redactText = (value) => value
  .replace(/\bgsk_[A-Za-z0-9_-]+\b/g, '[REDACTED]')
  .replace(/(Bearer\s+)[^\s,;]+/gi, '$1[REDACTED]')
  .replace(/((?:mongodb(?:\+srv)?|rediss?):\/\/[^:/\s]+:)[^@\s/]+@/gi, '$1[REDACTED]@');

const sanitize = (value, key, seen) => {
  if (/(?:api.?key|password|authorization|token|secret|prompt|extracted.?data)/i.test(key || '')) {
    return '[REDACTED]';
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactText(value.message),
      ...(process.env.NODE_ENV !== 'production' || configuredLevel === 'debug'
        ? { stack: redactText(value.stack || '') }
        : {})
    };
  }

  if (typeof value === 'string') {
    return redactText(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    const result = value.map(item => sanitize(item, '', seen));
    seen.delete(value);
    return result;
  }

  const result = Object.keys(value).reduce((entries, property) => {
    entries[property] = sanitize(value[property], property, seen);
    return entries;
  }, {});
  seen.delete(value);
  return result;
};

const write = (level, message, context) => {
  if (levels[level] < levels[configuredLevel]) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'hingebot-backend',
    message: redactText(String(message))
  };

  if (context !== undefined) {
    entry.context = sanitize(context, '', new WeakSet());
  }

  const output = `${JSON.stringify(entry)}\n`;
  (level === 'error' ? process.stderr : process.stdout).write(output);
};

module.exports = {
  debug: (message, context) => write('debug', message, context),
  info: (message, context) => write('info', message, context),
  warn: (message, context) => write('warn', message, context),
  error: (message, context) => write('error', message, context)
};
