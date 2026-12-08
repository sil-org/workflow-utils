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

/**
 * @typedef {object} NetsuiteRequestResult
 * @property {any} [data] - The parsed response body, if there was one.
 * @property {Record<string, any>} [headers] - The response headers, e.g. `location` after a create.
 * @property {string} [error] - Set (instead of `data` and `headers`) if the request failed. Check this, not `data`,
 *   to tell whether it succeeded: `data` is `null` after a create.
 */

/**
 * Send one request to the NetSuite REST API, returning a failure as `{ error }` instead of throwing. Unlike `request`,
 * a failure keeps NetSuite's error codes and the field each error is about.
 *
 * @param {Options} options
 * @param {Config} netsuiteConfig - Parsed once at startup, so a bad secret fails the run once instead of every request.
 * @param {(config: Config) => Pick<NetsuiteApiClient, 'request'>} [createClient]
 * @returns {Promise<NetsuiteRequestResult>}
 */
const netsuiteRequest = async (options, netsuiteConfig, createClient = (config) => new NetsuiteApiClient(config)) => {
  try {
    const client = createClient(netsuiteConfig)
    // Have the client return error responses instead of throwing: its error keeps only the first message, not
    // NetSuite's error codes and paths.
    const response = await client.request({
      ...options,
      overrides: { throwHttpErrors: false, ...options.overrides },
    })
    if (response.statusCode >= 400) {
      console.error('NetSuite API Error:', response.statusCode, JSON.stringify(response.data))
      return { error: `Failed to execute NetSuite request: ${describeNetsuiteError(response)}` }
    }
    logNetsuiteWarnings(response.headers)
    return { data: response.data, headers: response.headers }
  } catch (error) {
    const message = describeRequestFailure(error)
    console.error('NetSuite API Error:', message)
    return { error: `Failed to execute NetSuite request: ${message}` }
  }
}

/**
 * Run a SuiteQL query, fetching page after page until NetSuite has no more rows, or a limit is reached. Throws if the
 * query fails, since a caller can't carry on without its rows. Unlike `queryRecords`, the error keeps NetSuite's
 * details, and the query is sent as it is.
 *
 * @param {string} query - E.g. `SELECT id FROM customer WHERE isinactive = 'F'`. Use `sqlString` for values in it.
 * @param {Config} netsuiteConfig
 * @param {object} [options]
 * @param {number} [options.maxRecords] - The most rows to return (default 10,000).
 * @param {number} [options.timeoutSeconds] - Stop fetching more pages after this many seconds, and return what was
 *   fetched.
 * @param {(config: Config) => Pick<NetsuiteApiClient, 'request'>} [options.createClient]
 * @returns {Promise<any[]>} The rows. Each keeps NetSuite's `links` field.
 */
const netsuiteQuery = async (
  query,
  netsuiteConfig,
  { maxRecords = 10000, timeoutSeconds, createClient = (config) => new NetsuiteApiClient(config) } = {},
) => {
  const pageSize = Math.min(MAX_PAGE_SIZE, maxRecords)
  const start = Date.now()
  const client = createClient(netsuiteConfig)

  /** @type {any[]} */
  let rows = []
  let offset = 0
  let hasMore = true
  while (hasMore && rows.length < maxRecords) {
    // Checked only when another page is needed, so a query that finishes late isn't reported as stopped.
    if (offset > 0 && timeoutSeconds !== undefined && Date.now() - start >= timeoutSeconds * 1000) {
      console.warn(`SuiteQL query stopped after ${timeoutSeconds}s with ${rows.length} row(s)`)
      break
    }
    const page = await fetchSuiteqlPage(client, query, pageSize, offset)
    rows = rows.concat(page.items)
    hasMore = page.hasMore
    offset += pageSize
  }
  // More rows than asked for: either NetSuite has more, or the last page went past the limit.
  if (rows.length > maxRecords || (hasMore && rows.length >= maxRecords)) {
    console.warn(`SuiteQL query stopped at its limit of ${maxRecords} row(s), leaving out the rest`)
  }
  return rows.slice(0, maxRecords)
}

/**
 * Fetch one page of a SuiteQL query's rows. Throws if it fails, with NetSuite's error details.
 *
 * Not the client's `query()`, which sends the query without escaping it, deletes its line breaks without leaving a
 * space, and throws with only the first error message.
 *
 * @param {Pick<NetsuiteApiClient, 'request'>} client
 * @param {string} query
 * @param {number} limit
 * @param {number} offset
 * @returns {Promise<{ items: any[], hasMore: boolean }>}
 */
const fetchSuiteqlPage = async (client, query, limit, offset) => {
  let response
  try {
    response = await client.request({
      method: 'POST',
      path: `query/v1/suiteql?limit=${limit}&offset=${offset}`,
      body: JSON.stringify({ q: query }),
      overrides: { throwHttpErrors: false },
    })
  } catch (error) {
    const message = describeRequestFailure(error)
    console.error('NetSuite SuiteQL Error:', message)
    throw new Error(`Failed to execute SuiteQL query: ${message}`, { cause: error })
  }
  if (response.statusCode >= 400) {
    console.error('NetSuite SuiteQL Error:', response.statusCode, JSON.stringify(response.data))
    throw new Error(`Failed to execute SuiteQL query: ${describeNetsuiteError(response)}`)
  }
  if (!Array.isArray(response.data?.items)) {
    console.error('NetSuite SuiteQL Error:', response.statusCode, JSON.stringify(response.data))
    throw new Error(`Failed to execute SuiteQL query: HTTP ${response.statusCode}, with no rows in the response`)
  }
  return response.data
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
  for (const detail of data?.['o:errorDetails'] ?? []) {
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
