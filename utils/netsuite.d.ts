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
 * @deprecated Use `netsuiteRequest`, which retries temporary failures and keeps NetSuite's error details. It returns
 *   `{ error }` instead of throwing, so check `error` rather than relying on a `try`/`catch`. After a create, it
 *   returns the new record's URL in `headers.location` rather than fetching the record.
 * @param {Options} options - Request options
 * @param {Config} config - NetSuite configuration
 * @returns {Promise<import('netsuite-api-client').NetsuiteResponse>}
 */
export function request(options: Options, config: Config): Promise<import("netsuite-api-client").NetsuiteResponse>;
/**
 * Run a SuiteQL query to get a specific (single) NetSuite record.
 * @deprecated Use `netsuiteQuery`, which retries temporary failures and keeps NetSuite's error details. It returns
 *   `{ rows, hasMore }`, or `{ error }` instead of throwing. To get one record, pass `{ limit: 1 }`: `hasMore` is true
 *   if the query matched more than one, which this function treats as an error.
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
 * @deprecated Use `netsuiteQuery`, which retries temporary failures and keeps NetSuite's error details. It returns
 *   `{ rows, hasMore }`, or `{ error }` instead of throwing. It takes its limits in an options object,
 *   `{ limit, timeoutSeconds }`, not as arguments, and has no default limit, where this function's is 1,000 rows.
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
     * - The HTTP status of NetSuite's response, e.g. 404. Missing if NetSuite didn't send one,
     * e.g. when it couldn't be reached.
     */
    status?: number;
    /**
     * - The parsed response body, if there was one, e.g. a record, or a list of them with
     * `hasMore`.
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
export type NetsuiteQueryResult = {
    /**
     * - The rows, unless the query failed. Each keeps NetSuite's `links` field.
     */
    rows?: any[];
    /**
     * - Whether NetSuite has more rows than those returned: because of `limit`,
     * `timeoutSeconds`, or NetSuite's own limit of 100,000 rows to a query.
     */
    hasMore?: boolean;
    /**
     * - Set (instead of `rows` and `hasMore`) if the query failed, even if some pages of rows
     * had been fetched.
     */
    error?: string;
    /**
     * - With `error`, the HTTP status of NetSuite's response, if it sent one.
     */
    status?: number;
};
/**
 * Run a SuiteQL query, returning a failure as `{ error }` instead of throwing. It fetches page after page until it has
 * every row, or `limit` rows, or `timeoutSeconds` has passed: `hasMore` says whether NetSuite has rows it didn't
 * return. Unlike `queryRecords`, a failure keeps NetSuite's details, and the query is sent as it is. Like
 * `netsuiteRequest`, it tries a page again after a temporary failure.
 *
 * To work through more rows than one call should fetch (or than NetSuite's limit of 100,000 to a query), page by key:
 * e.g. `WHERE id > <the last row's id> ORDER BY id`, with a `limit`, until `hasMore` is false.
 *
 * @param {string} query - E.g. `SELECT id FROM customer WHERE isinactive = 'F'`. Use `sqlString` for values in it.
 * @param {Config} netsuiteConfig
 * @param {object} [options]
 * @param {number} [options.limit] - The most rows to return (default: all of them).
 * @param {number} [options.timeoutSeconds] - Stop fetching more pages after this many seconds, and return what was
 *   fetched.
 * @param {(config: Config) => Client} [options.createClient]
 * @param {(ms: number) => Promise<unknown>} [options.wait] - Waits before a retry (for tests).
 * @returns {Promise<NetsuiteQueryResult>}
 */
export function netsuiteQuery(query: string, netsuiteConfig: Config, { limit, timeoutSeconds, createClient, wait }?: {
    limit?: number;
    timeoutSeconds?: number;
    createClient?: (config: Config) => Client;
    wait?: (ms: number) => Promise<unknown>;
}): Promise<NetsuiteQueryResult>;
/**
 * One try at a request: NetSuite's response, or the error the client threw.
 *
 * @typedef {{ response?: import('netsuite-api-client').NetsuiteResponse, error?: any }} Try
 */
/**
 * @typedef {object} NetsuiteRequestResult
 * @property {number} [status] - The HTTP status of NetSuite's response, e.g. 404. Missing if NetSuite didn't send one,
 *   e.g. when it couldn't be reached.
 * @property {any} [data] - The parsed response body, if there was one, e.g. a record, or a list of them with
 *   `hasMore`.
 * @property {Record<string, any>} [headers] - The response headers, e.g. `location` after a create.
 * @property {string} [error] - Set (instead of `data` and `headers`) if the request failed. Check this, not `data`,
 *   to tell whether it succeeded: `data` is `null` after a create.
 */
/**
 * @typedef {object} NetsuiteQueryResult
 * @property {any[]} [rows] - The rows, unless the query failed. Each keeps NetSuite's `links` field.
 * @property {boolean} [hasMore] - Whether NetSuite has more rows than those returned: because of `limit`,
 *   `timeoutSeconds`, or NetSuite's own limit of 100,000 rows to a query.
 * @property {string} [error] - Set (instead of `rows` and `hasMore`) if the query failed, even if some pages of rows
 *   had been fetched.
 * @property {number} [status] - With `error`, the HTTP status of NetSuite's response, if it sent one.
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
