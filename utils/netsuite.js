import { setTimeout as sleep } from 'node:timers/promises'
import { inspect } from 'node:util'
import { NetsuiteApiClient } from 'netsuite-api-client'

/**
 * Represents the NetSuite OAuth configuration.
 * @typedef {import('netsuite-api-client').NetsuiteOptions} Config
 */

/**
 * Options for a NetSuite request. See https://github.com/julbrs/netsuite-api-client/blob/main/src/types.ts
 * @typedef {import('netsuite-api-client').NetsuiteRequestOptions} Options - Request options
 */

/**
 * Gets the portion of the URL starting with '/record'. Used to obtain a GET query path from the "location" response
 * header on a NetSuite POST request.
 * @param {string | string[]} url
 * @returns {string}
 */
export function getRecordPath(url) {
  const u = Array.isArray(url) ? url[0] : url
  const startIndex = u.indexOf('/record')
  if (startIndex === -1) {
    return u
  }
  return u.substring(startIndex)
}

const handleTimeout = (start, count, timeout, timeoutRecords) => {
  const duration = Date.now() - start
  if (timeout && duration >= timeout * 1000) {
    console.error(`Timeout reached at ${duration / 1000} seconds`)
    return true
  }

  if (timeoutRecords && count >= timeoutRecords) {
    console.error(`Timeout reached at ${count} records in ${duration / 1000} seconds`)
    return true
  }

  return false
}

/**
 * Send a request to NetSuite
 * @deprecated Use `netsuiteRequest`, which retries temporary failures and keeps NetSuite's error details. It returns
 *   `{ error }` instead of throwing, so check `error` rather than relying on a `try`/`catch`. After a create, it
 *   returns the new record's URL in `headers.location` rather than fetching the record.
 * @param {Options} options - Request options
 * @param {Config} config - NetSuite configuration
 * @returns {Promise<import('netsuite-api-client').NetsuiteResponse>}
 */
export async function request(options, config) {
  const client = new NetsuiteApiClient(config)

  try {
    const response = await client.request(options)
    console.log('NetSuite response headers:', {
      'x-netsuite-propertyvalidation': response.headers['x-netsuite-propertyvalidation'],
      'x-netsuite-warning': response.headers['x-netsuite-warning'],
    })
    // After a POST request to a '/record' path, make a GET call to retrieve the new record.
    if (options.method === 'POST' && options?.path?.startsWith('/record') && response.headers['location']) {
      options.method = 'GET'
      options.path = getRecordPath(response.headers['location'])
      delete options.body
      console.log(`requesting new record from NetSuite at: ${options.path}`)
      return await client.request(options)
    }
    return response
  } catch (error) {
    const msg = error instanceof Error ? error.message : error
    console.error('NetSuite API Error:', msg)
    throw new Error(`Failed to execute NetSuite request: ${msg}`)
  }
}

/**
 * Run a SuiteQL query to get a specific (single) NetSuite record.
 * @deprecated Use `netsuiteQuery`, which retries temporary failures and keeps NetSuite's error details. It returns
 *   `{ rows, hasMore }`, or `{ error }` instead of throwing. To get one record, pass `{ limit: 1 }`: `hasMore` is true
 *   if the query matched more than one, which this function treats as an error.
 * @param {string} query - SuiteQL Query
 * @param {Config} config - NetSuite configuration
 * @returns {Promise<any>}
 */
export async function queryRecord(query, config) {
  const client = new NetsuiteApiClient(config)
  const limit = 1
  let offset = 0
  /** @type {import('netsuite-api-client').NetsuiteQueryResult} */
  let response

  try {
    response = await client.query(query, limit, offset)
  } catch (error) {
    const msg = error instanceof Error ? error.message : error

    throw Error(`NetSuite SuiteQL error: ${msg}`)
  }

  if (response?.items.length === 0) {
    return null
  }

  if (response?.items.length !== 1) {
    throw new Error(
      `Expected 1 record but found ${response.items.length} records (ids: ${response.items.map((item) => item.id).join(', ')}) for query: ${query}`,
    )
  }

  return response.items[0]
}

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
export async function queryRecords(query, config, timeout = null, timeoutRecords = 1000) {
  const client = new NetsuiteApiClient(config)
  const limit = Math.min(1000, timeoutRecords)
  let offset = 0
  const start = Date.now()
  let response = {}

  try {
    let items = []
    do {
      response = await client.query(query, limit, offset)
      items = items.concat(response.items)
      offset += limit

      if (handleTimeout(start, items.length, timeout, timeoutRecords)) {
        break
      }
    } while (response.hasMore)

    return items
  } catch (error) {
    console.error('NetSuite API Error:', error.response?.data || error.message)
    throw new Error(`Failed to execute SuiteQL query: ${error.response?.data?.detail || error.message}`)
  }
}

/** Returns a safe SQL or SuiteQL string literal, including the surrounding single quotes.
 * @param {any} value
 * @returns {string}
 */
export function sqlString(value) {
  if (value === null || value === undefined) {
    return "''"
  }

  const s = String(value).replace(/\0/g, '').replace(/'/g, "''")
  return `'${s}'`
}

/** The most rows NetSuite returns in one page of a SuiteQL query. */
const MAX_PAGE_SIZE = 1000

/** The most rows NetSuite returns from one SuiteQL query, across all of its pages. */
const MAX_QUERY_ROWS = 100000

/** How long to wait before each retry after a temporary failure, so a request gets up to 4 tries in all. */
const RETRY_DELAYS_MS = [1000, 2000, 4000]

/** The longest wait a `Retry-After` header can ask for. */
const MAX_RETRY_AFTER_MS = 30000

/** The error codes of a request that couldn't reach NetSuite or lost its connection: those got retries by default. */
const NETWORK_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'EADDRINUSE',
  'ECONNREFUSED',
  'EPIPE',
  'ENOTFOUND',
  'ENETUNREACH',
  'EAI_AGAIN',
])

/** A path that creates a record, e.g. `/record/v1/customer`, which a record's external ID can be added to. */
const RECORD_CREATE_PATH = /^\/?record\/v1\/[^/?]+$/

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
 * @param {(config: Config) => Pick<NetsuiteApiClient, 'request'>} [requestOptions.createClient]
 * @param {(ms: number) => Promise<unknown>} [requestOptions.wait] - Waits before a retry (for tests).
 * @returns {Promise<NetsuiteRequestResult>}
 */
const netsuiteRequest = async (
  options,
  netsuiteConfig,
  { createClient = (config) => new NetsuiteApiClient(config), wait = sleep } = {},
) => {
  const { client, error } = setUpClient(createClient, netsuiteConfig)
  if (error) {
    return { error }
  }
  const isCreate = options.method?.toUpperCase() === 'POST' && RECORD_CREATE_PATH.test(options.path ?? '')
  const externalId = isCreate ? externalIdOf(options.body) : undefined
  // Other POSTs could create something twice, e.g. a create with no external ID.
  const canRetry = options.method?.toUpperCase() !== 'POST' || externalId !== undefined
  const tries = canRetry ? await sendWithRetries(client, options, wait) : [await sendOnce(client, options)]

  // A 429 means NetSuite didn't process the request, but after any other failure it may have.
  const mayHaveBeenProcessed = tries.slice(0, -1).some(({ response }) => response?.statusCode !== 429)
  const lastStatus = tries.at(-1).response?.statusCode
  if (mayHaveBeenProcessed && lastStatus === 404 && options.method?.toUpperCase() === 'DELETE') {
    console.warn('NetSuite found no record to delete, so an earlier try that seemed to fail deleted it')
    // As a delete's own response would be.
    return { status: 204, data: null, headers: {} }
  }
  const result = toResult(tries, 'the request')
  if (mayHaveBeenProcessed && lastStatus === 400 && externalId !== undefined) {
    return addLinkToExistingRecord(result, client, options.path, externalId, wait)
  }
  return result
}

/**
 * Add a link to the record with this external ID, if there is one, to a create's error.
 *
 * @param {NetsuiteRequestResult} result
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {string} recordPath - E.g. `/record/v1/customer`.
 * @param {string} externalId
 * @param {(ms: number) => Promise<unknown>} wait
 * @returns {Promise<NetsuiteRequestResult>}
 */
const addLinkToExistingRecord = async (result, client, recordPath, externalId, wait) => {
  const location = await findRecordByExternalId(client, recordPath, externalId, wait)
  if (!location) {
    return result
  }
  return {
    ...result,
    error: `${result.error}. An earlier try that seemed to fail may have created the record: ${location}`,
  }
}

/**
 * Create the NetSuite client, returning a failure, e.g. a missing config, as `{ error }` instead of throwing.
 *
 * @param {(config: Config) => Pick<NetsuiteApiClient, 'request'>} createClient
 * @param {Config} netsuiteConfig
 * @returns {{ client: Pick<NetsuiteApiClient, 'request'>, error?: undefined } | { client?: undefined, error: string }}
 */
const setUpClient = (createClient, netsuiteConfig) => {
  try {
    return { client: createClient(netsuiteConfig) }
  } catch (error) {
    const message = error instanceof Error ? error.message : inspect(error)
    console.error('NetSuite API Error:', message)
    return { error: `Failed to set up the NetSuite client: ${message}` }
  }
}

/**
 * Read the external ID a create gives its new record, if any.
 *
 * @param {string} [body]
 * @returns {string | undefined}
 */
const externalIdOf = (body) => {
  try {
    return JSON.parse(body ?? '{}')?.externalId ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Find a record by its external ID.
 *
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {string} recordPath - E.g. `/record/v1/customer`.
 * @param {string} externalId
 * @param {(ms: number) => Promise<unknown>} wait
 * @returns {Promise<string | undefined>} The record's URL, as a create's `location` header gives it, if it exists.
 */
const findRecordByExternalId = async (client, recordPath, externalId, wait) => {
  const path = `${recordPath}/eid:${encodeURIComponent(externalId)}`
  const { response } = (await sendWithRetries(client, { method: 'GET', path }, wait)).at(-1)
  if (response?.statusCode !== 200) {
    return undefined
  }
  const selfLink = response.data?.links?.find((/** @type {any} */ link) => link.rel === 'self')
  return selfLink?.href ?? `${recordPath}/${response.data?.id}`
}

/**
 * Turn the last try at a request into its result, logging a failure. The error message tells NetSuite answering with
 * an error (e.g. `NetSuite returned an error for the request: HTTP 400: ...`) from getting no answer it could read
 * (e.g. `Sending the request to NetSuite failed: socket hang up`).
 *
 * @param {Try[]} tries
 * @param {string} what - What was sent, for the error message, e.g. `the request`.
 * @returns {NetsuiteRequestResult}
 */
const toResult = (tries, what) => {
  const { response, error } = tries.at(-1)
  if (!response) {
    const message = describeRequestFailure(error)
    console.error('NetSuite API Error:', message)
    return { error: `Sending ${what} to NetSuite failed${afterTries(tries)}: ${message}` }
  }
  if (response.statusCode >= 400) {
    console.error('NetSuite API Error:', response.statusCode, JSON.stringify(response.data))
    return {
      error: `NetSuite returned an error for ${what}${afterTries(tries)}: ${describeNetsuiteError(response)}`,
      status: response.statusCode,
    }
  }
  logNetsuiteWarnings(response.headers)
  return { status: response.statusCode, data: response.data, headers: response.headers }
}

/**
 * Send a request, and try again after a temporary failure, up to 4 tries in all.
 *
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {Options} options
 * @param {(ms: number) => Promise<unknown>} wait
 * @returns {Promise<Try[]>} Every try, in order.
 */
const sendWithRetries = async (client, options, wait) => {
  const tries = [await sendOnce(client, options)]
  for (const delayMs of RETRY_DELAYS_MS) {
    const lastTry = tries.at(-1)
    if (!isTemporaryFailure(lastTry)) {
      break
    }
    const waitMs = retryAfterMs(lastTry.response) ?? delayMs
    console.warn(`NetSuite request failed (${describeTry(lastTry)}), so trying again in ${waitMs / 1000}s`)
    await wait(waitMs)
    tries.push(await sendOnce(client, options))
  }
  return tries
}

/**
 * Send a request once.
 *
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {Options} options
 * @returns {Promise<Try>}
 */
const sendOnce = async (client, options) => {
  try {
    const response = await client.request({
      ...options,
      overrides: {
        // After the caller's overrides, so these two always apply.
        ...options.overrides,
        // Return error responses instead of throwing: the client's error keeps only the first message, not
        // NetSuite's error codes and paths.
        throwHttpErrors: false,
        // got's own retries would resend the same OAuth signature, which NetSuite accepts only once. A new call
        // to client.request() signs the request anew.
        retry: { limit: 0 },
      },
    })
    return { response }
  } catch (error) {
    return { error }
  }
}

/**
 * Whether a try failed in a way that another try may not: NetSuite is busy or down, or couldn't be reached.
 *
 * @param {Try} lastTry
 */
const isTemporaryFailure = ({ response, error }) => {
  if (response) {
    return response.statusCode === 429 || response.statusCode >= 500
  }
  // An outage page isn't JSON, so the client fails to parse it.
  return error instanceof SyntaxError || NETWORK_ERROR_CODES.has(error?.code)
}

/**
 * Read how long NetSuite asks to wait before a retry, if it says, in its `Retry-After` header.
 *
 * @param {import('netsuite-api-client').NetsuiteResponse} [response]
 * @returns {number | undefined} The wait in milliseconds.
 */
const retryAfterMs = (response) => {
  const header = String(response?.headers?.['retry-after'] ?? '')
  // Only a number of seconds: the header's other form, a date, gets the usual wait.
  return /^\d+$/.test(header) ? Math.min(Number(header) * 1000, MAX_RETRY_AFTER_MS) : undefined
}

/**
 * Say, in an error message, how many tries a request had, if more than one.
 *
 * @param {Try[]} tries
 */
const afterTries = (tries) => (tries.length > 1 ? ` after ${tries.length} tries` : '')

/**
 * Describe how a try failed.
 *
 * @param {Try} failedTry
 */
const describeTry = ({ response, error }) =>
  response ? describeNetsuiteError(response) : describeRequestFailure(error)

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
 * @param {(config: Config) => Pick<NetsuiteApiClient, 'request'>} [options.createClient]
 * @param {(ms: number) => Promise<unknown>} [options.wait] - Waits before a retry (for tests).
 * @returns {Promise<NetsuiteQueryResult>}
 */
const netsuiteQuery = async (
  query,
  netsuiteConfig,
  { limit, timeoutSeconds, createClient = (config) => new NetsuiteApiClient(config), wait = sleep } = {},
) => {
  const maxRows = Math.min(limit ?? MAX_QUERY_ROWS, MAX_QUERY_ROWS)
  const pageSize = Math.min(MAX_PAGE_SIZE, maxRows)
  const start = Date.now()
  const { client, error } = setUpClient(createClient, netsuiteConfig)
  if (error) {
    return { error }
  }

  /** @type {any[]} */
  let rows = []
  let offset = 0
  let hasMore = true
  while (hasMore && rows.length < maxRows) {
    // Checked only when another page is needed, so a query that finishes late isn't reported as stopped.
    if (offset > 0 && timeoutSeconds !== undefined && Date.now() - start >= timeoutSeconds * 1000) {
      console.warn(`SuiteQL query stopped after ${timeoutSeconds}s with ${rows.length} row(s), leaving out the rest`)
      break
    }
    const page = await fetchSuiteqlPage(client, query, pageSize, offset, wait)
    if (page.error) {
      return page
    }
    rows = rows.concat(page.data.items)
    hasMore = page.data.hasMore
    offset += pageSize
  }
  // Not when the caller's own limit is what stopped it.
  if ((limit === undefined || limit > MAX_QUERY_ROWS) && hasMore && rows.length >= MAX_QUERY_ROWS) {
    console.warn(`SuiteQL query stopped at NetSuite's limit of ${MAX_QUERY_ROWS} rows, leaving out the rest`)
  }
  // The last page can go past the limit.
  return { rows: rows.slice(0, maxRows), hasMore: hasMore || rows.length > maxRows }
}

/**
 * Fetch one page of a SuiteQL query's rows.
 *
 * Not the client's `query()`, which sends the query without escaping it, deletes its line breaks without leaving a
 * space, and throws with only the first error message.
 *
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {string} query
 * @param {number} limit
 * @param {number} offset
 * @param {(ms: number) => Promise<unknown>} wait
 * @returns {Promise<NetsuiteRequestResult>} With `data.items` and `data.hasMore`, unless it failed.
 */
const fetchSuiteqlPage = async (client, query, limit, offset, wait) => {
  const tries = await sendWithRetries(
    client,
    {
      method: 'POST',
      path: `query/v1/suiteql?limit=${limit}&offset=${offset}`,
      body: JSON.stringify({ q: query }),
    },
    wait,
  )
  const result = toResult(tries, 'the SuiteQL query')
  // Not a query that found nothing, which has an empty list.
  if (!result.error && !Array.isArray(result.data?.items)) {
    console.error('NetSuite API Error:', result.status, JSON.stringify(result.data))
    return {
      error: `NetSuite's response to the SuiteQL query had no list of rows (HTTP ${result.status})`,
      status: result.status,
    }
  }
  return result
}

/**
 * Describe an error the client threw, rather than returned as a response, e.g. when NetSuite couldn't be reached.
 *
 * @param {unknown} error
 */
const describeRequestFailure = (error) => {
  // The client parses every response as JSON, so an error page that isn't JSON, e.g. during an outage, fails before
  // its status can be checked.
  if (error instanceof SyntaxError) {
    return `NetSuite's response wasn't JSON, e.g. an outage page (${error.message})`
  }
  // inspect() shows what's in a thrown value that isn't an Error, which String() would make `[object Object]`.
  return error instanceof Error ? error.message : inspect(error)
}

/**
 * Summarize NetSuite's error details, e.g. `HTTP 400: This record already exists. (USER_ERROR)`.
 *
 * @param {import('netsuite-api-client').NetsuiteResponse} response
 */
const describeNetsuiteError = ({ statusCode, data }) => {
  let description = `HTTP ${statusCode}`
  const details = data?.['o:errorDetails']
  // Only details shaped as NetSuite sends them, so an odd error body can't make the helpers throw.
  const validDetails = Array.isArray(details) ? details.filter((detail) => detail && typeof detail === 'object') : []
  for (const detail of validDetails) {
    description += `: ${detail.detail} (${detail['o:errorCode']})`
    // Which field it's about, when NetSuite says.
    if (detail['o:errorPath']) {
      description += ` at ${detail['o:errorPath']}`
    }
  }
  return description
}

/**
 * Log NetSuite's warning headers, if any. A create succeeds even when NetSuite ignores a field it doesn't recognize,
 * and these headers are the only place it says so.
 *
 * @param {Record<string, any>} [headers]
 */
const logNetsuiteWarnings = (headers = {}) => {
  for (const name of ['x-netsuite-propertyvalidation', 'x-netsuite-warning']) {
    if (headers[name]) {
      console.warn(`NetSuite ${name}:`, headers[name])
    }
  }
}

export { netsuiteQuery, netsuiteRequest }
