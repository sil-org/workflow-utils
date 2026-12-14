/**
 * Represents the NetSuite OAuth configuration.
 * @typedef {import('netsuite-api-client').NetsuiteOptions} Config
 */
/**
 * Options for a NetSuite request. See https://github.com/julbrs/netsuite-api-client/blob/main/src/types.ts
 * @typedef {import('netsuite-api-client').NetsuiteRequestOptions} Options - Request options
 */
/**
 * The part of a NetSuite client that these helpers use: its `request` method. A test can pass a fake with only that.
 * @typedef {{ request: NetsuiteApiClient['request'] }} Client
 */
/**
 * Gets the portion of the URL starting with '/record'. Used to obtain a GET query path from the "location" response
 * header on a NetSuite POST request.
 * @param {string | string[]} url
 * @returns {string}
 */
export function getRecordPath(url: string | string[]): string;
/**
 * Send a request to NetSuite
 * @param {Options} options - Request options
 * @param {Config} config - NetSuite configuration
 * @returns {Promise<import('netsuite-api-client').NetsuiteResponse>}
 */
export function request(options: Options, config: Config): Promise<import("netsuite-api-client").NetsuiteResponse>;
/**
 * Run a SuiteQL query to get a specific (single) NetSuite record.
 * @param {string} query - SuiteQL Query
 * @param {Config} config - NetSuite configuration
 * @returns {Promise<any>}
 */
export function queryRecord(query: string, config: Config): Promise<any>;
/**
 * Run a SuiteQL query against NetSuite records.
 * @param {string} query - SuiteQL Query
 * @param {Config} config - NetSuite configuration
 * @param {?Number} timeout - The timeout in seconds
 * @param {Number} timeoutRecords - The maximum number of records to return before timing out
 * @returns {Promise<Array>}
 */
export function queryRecords(query: string, config: Config, timeout?: number | null, timeoutRecords?: number): Promise<any[]>;
/** Returns a safe SQL or SuiteQL string literal, including the surrounding single quotes.
 * @param {any} value
 * @returns {string}
 */
export function sqlString(value: any): string;
/**
 * Represents the NetSuite OAuth configuration.
 */
export type Config = import("netsuite-api-client").NetsuiteOptions;
/**
 * - Request options
 */
export type Options = import("netsuite-api-client").NetsuiteRequestOptions;
/**
 * The part of a NetSuite client that these helpers use: its `request` method. A test can pass a fake with only that.
 */
export type Client = {
    request: NetsuiteApiClient["request"];
};
/**
 * One try at a request: NetSuite's response, or the error the client threw.
 */
export type Try = {
    response?: import("netsuite-api-client").NetsuiteResponse;
    error?: any;
};
export type NetsuiteRequestResult = {
    /**
     * - The parsed response body, if there was one.
     */
    data?: any;
    /**
     * - The response headers, e.g. `location` after a create.
     */
    headers?: Record<string, any>;
    /**
     * - Set (instead of `data` and `headers`) if the request failed. Check this, not `data`,
     * to tell whether it succeeded: `data` is `null` after a create.
     */
    error?: string;
};
/**
 * Run a SuiteQL query, fetching page after page until NetSuite has no more rows, or a limit is reached. Throws if the
 * query fails, since a caller can't carry on without its rows. Unlike `queryRecords`, the error keeps NetSuite's
 * details, and the query is sent as it is. Like `netsuiteRequest`, it tries a page again after a temporary failure.
 *
 * @param {string} query - E.g. `SELECT id FROM customer WHERE isinactive = 'F'`. Use `sqlString` for values in it.
 * @param {Config} netsuiteConfig
 * @param {object} [options]
 * @param {number} [options.maxRecords] - The most rows to return (default 10,000).
 * @param {number} [options.timeoutSeconds] - Stop fetching more pages after this many seconds, and return what was
 *   fetched.
 * @param {(config: Config) => Client} [options.createClient]
 * @param {(ms: number) => Promise<unknown>} [options.wait] - Waits before a retry (for tests).
 * @returns {Promise<any[]>} The rows. Each keeps NetSuite's `links` field.
 */
export function netsuiteQuery(query: string, netsuiteConfig: Config, { maxRecords, timeoutSeconds, createClient, wait }?: {
    maxRecords?: number;
    timeoutSeconds?: number;
    createClient?: (config: Config) => Client;
    wait?: (ms: number) => Promise<unknown>;
}): Promise<any[]>;
/**
 * One try at a request: NetSuite's response, or the error the client threw.
 *
 * @typedef {{ response?: import('netsuite-api-client').NetsuiteResponse, error?: any }} Try
 */
/**
 * @typedef {object} NetsuiteRequestResult
 * @property {any} [data] - The parsed response body, if there was one.
 * @property {Record<string, any>} [headers] - The response headers, e.g. `location` after a create.
 * @property {string} [error] - Set (instead of `data` and `headers`) if the request failed. Check this, not `data`,
 *   to tell whether it succeeded: `data` is `null` after a create.
 */
/**
 * Send a request to the NetSuite REST API, returning a failure as `{ error }` instead of throwing. Unlike `request`,
 * a failure keeps NetSuite's error codes and the field each error is about.
 *
 * After a temporary failure (a 429 or 5xx response, a lost connection, or an outage page), it tries again, up to 4
 * tries in all. It retries a create (a POST to a record type) only if the record has an `externalId`, as NetSuite
 * won't create a second record with the same one. If a retried create fails as a duplicate, an earlier try that
 * seemed to fail may have made the record, or the record may have existed already: nothing here can tell which, so
 * it stays an error, with a link to the record to check. If a retried delete finds no record, an earlier try deleted
 * it, so that's a success.
 *
 * @param {Options} options
 * @param {Config} netsuiteConfig - Parsed once at startup, so a bad secret fails the run once instead of every request.
 * @param {object} [requestOptions]
 * @param {(config: Config) => Client} [requestOptions.createClient]
 * @param {(ms: number) => Promise<unknown>} [requestOptions.wait] - Waits before a retry (for tests).
 * @returns {Promise<NetsuiteRequestResult>}
 */
export function netsuiteRequest(options: Options, netsuiteConfig: Config, { createClient, wait }?: {
    createClient?: (config: Config) => Client;
    wait?: (ms: number) => Promise<unknown>;
}): Promise<NetsuiteRequestResult>;
import { NetsuiteApiClient } from 'netsuite-api-client';
