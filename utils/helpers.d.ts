/**
 * Returns a Date object with the end_of_month.beginning_of_day from a Date Time
 * @param {Date | string} date
 * @return {Date}
 */
export function lastDay(date: Date | string): Date;
/**
 * Normalize strings
 * @param {string | undefined} v
 * @returns {string}
 */
export function normalizeString(v: string | undefined): string;
/**
 * Parse a secret holding a JSON object. The error never includes the parser's
 * message, which can quote part of the secret.
 *
 * @param {Record<string, string|undefined>} env
 * @param {string} name
 * @returns {Record<string, any>}
 */
export function parseJsonSecret(env: Record<string, string | undefined>, name: string): Record<string, any>;
/**
 * Return an environment variable's value, or throw an error naming it if it's missing or empty.
 *
 * @param {Record<string, string|undefined>} env
 * @param {string} name
 * @returns {string}
 */
export function requireEnv(env: Record<string, string | undefined>, name: string): string;
/**
 * Check if string starts with a prefix
 * @param {string} val
 * @param {string} prefix
 * @returns {boolean}
 */
export function startsWith(val: string, prefix: string): boolean;
