/** Namespaced logger; keeps noise out of the page console in production. */
const DEBUG = false;

export function createLogger(ns: string) {
  const prefix = `[x-ai-copilot:${ns}]`;
  return {
    debug: (...args: unknown[]) => {
      if (DEBUG) console.debug(prefix, ...args);
    },
    info: (...args: unknown[]) => console.info(prefix, ...args),
    warn: (...args: unknown[]) => console.warn(prefix, ...args),
    error: (...args: unknown[]) => console.error(prefix, ...args),
  };
}
