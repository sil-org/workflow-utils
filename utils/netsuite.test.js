import assert from 'node:assert/strict'
import { loadEnvFile } from 'node:process'
import { describe, it } from 'node:test'
import { netsuite } from '../index.js'

try {
  loadEnvFile('.env')
} catch (error) {
  if (error.code === 'ENOENT') {
    console.log('No env file found, proceeding without it')
  } else {
    throw error
  }
}

describe('netsuite.getRecordPath', () => {
  it('should get the record path from the URL', () => {
    const testCases = [
      {
        row: 'https://3308420-sb1.suitetalk.api.netsuite.com/services/rest/record/v1/invoice/897889',
        expected: '/record/v1/invoice/897889',
      },
      {
        row: 'https://3308420.suitetalk.api.netsuite.com/services/rest/record/v1/journalentry/1114292',
        expected: '/record/v1/journalentry/1114292',
      },
    ]
    testCases.forEach(({ row, expected }) => {
      assert.strictEqual(netsuite.getRecordPath(row), expected)
    })
  })
})

describe('netsuite.queryRecords', () => {
  it('should get the requested records', async (testContext) => {
    if (!process.env.NETSUITE_CONFIG_DEV) {
      testContext.skip('NETSUITE_CONFIG_DEV not defined, skipping test')
      return
    }
    const config = JSON.parse(process.env.NETSUITE_CONFIG_DEV)
    const query = `
      SELECT exchangerate
      FROM currencyrate
      WHERE basecurrency = 1
        AND ROWNUM <= 2;
    `

    const response = await netsuite.queryRecords(query, config, 30)
    assert.equal(response.length, 2)
    assert.ok(
      Object.prototype.hasOwnProperty.call(response[0], 'exchangerate'),
      'Did not find the expected field in the response. Did the call succeed?',
    )
  })
})

describe('netsuite.queryRecord', () => {
  it('should get the requested record', async (testContext) => {
    if (!process.env.NETSUITE_CONFIG_DEV) {
      testContext.skip('NETSUITE_CONFIG_DEV not defined, skipping test')
      return
    }
    const config = JSON.parse(process.env.NETSUITE_CONFIG_DEV)
    const query = `
      SELECT exchangerate
      FROM currencyrate
      WHERE basecurrency = 1
        AND ROWNUM <= 2;
    `

    const response = await netsuite.queryRecord(query, config)
    assert.ok(
      Object.prototype.hasOwnProperty.call(response, 'exchangerate'),
      'Did not find the expected field in the response. Did the call succeed?',
    )
  })
})

describe('netsuite.request', () => {
  it('should get the requested custom record', async (testContext) => {
    if (!process.env.NETSUITE_CONFIG_DEV) {
      testContext.skip('NETSUITE_CONFIG_DEV not defined, skipping test')
      return
    }
    const config = JSON.parse(process.env.NETSUITE_CONFIG_DEV)

    const response = await netsuite.request(
      {
        method: 'GET',
        path: '/record/v1/customrecord_cseg3/4670',
        body: '',
      },
      config,
    )

    assert.strictEqual(response.data.id, '4670')
  })

  it('should get the requested customer', async (testContext) => {
    if (!process.env.NETSUITE_CONFIG_DEV) {
      testContext.skip('NETSUITE_CONFIG_DEV not defined, skipping test')
      return
    }
    const config = JSON.parse(process.env.NETSUITE_CONFIG_DEV)

    const response = await netsuite.request(
      {
        method: 'PATCH',
        path: '/record/v1/customer/4216',
        body: '{"isInactive":false}',
      },
      config,
    )
    assert.strictEqual(response.statusCode, 204)
  })
})

describe('suiteqlString', () => {
  it('returns empty string literal for null/undefined', () => {
    assert.equal(netsuite.sqlString(null), "''")
    assert.equal(netsuite.sqlString(undefined), "''")
  })

  it('wraps regular strings in single quotes', () => {
    assert.equal(netsuite.sqlString('abc'), "'abc'")
    assert.equal(netsuite.sqlString(''), "''")
  })

  it('escapes single quotes by doubling them', () => {
    assert.equal(netsuite.sqlString("O'Brien"), "'O''Brien'")
    assert.equal(netsuite.sqlString("a'b'c"), "'a''b''c'")
  })

  it('does not special-case double quotes or backticks', () => {
    assert.equal(netsuite.sqlString('he said "hi"'), `'he said "hi"'`)
    assert.equal(netsuite.sqlString('use `code`'), "'use `code`'")
  })

  it('removes NUL characters defensively', () => {
    assert.equal(netsuite.sqlString('a\u0000b'), "'ab'")
  })

  it('stringifies non-strings', () => {
    assert.equal(netsuite.sqlString(123), "'123'")
    assert.equal(netsuite.sqlString(true), "'true'")
  })
})

/** @import { NetsuiteOptions, NetsuiteRequestOptions } from 'netsuite-api-client' */

/** @type {NetsuiteRequestOptions} */
const options = { method: 'POST', path: '/record/v1/advIntercompanyJournalEntry', body: '{}' }

/** @type {NetsuiteOptions} */
const config = { consumer_key: '', consumer_secret_key: '', token: '', token_secret: '', realm: '' }

/**
 * A response from the NetSuite API client.
 *
 * @param {number} statusCode
 * @param {any} [data]
 * @param {Record<string, string>} [headers]
 */
const response = (statusCode, data = null, headers = {}) => /** @type {any} */ ({ statusCode, data, headers })

/**
 * A fake client whose request() returns each of `outcomes` in turn, or throws it if it's an Error, recording what
 * it was sent.
 *
 * @param {...any} outcomes
 */
const fakeClientReturning = (...outcomes) => {
  /** @type {any[]} */
  const sent = []
  const request = async (/** @type {any} */ requestOptions) => {
    sent.push(requestOptions)
    const outcome = outcomes[sent.length - 1]
    if (outcome === undefined) {
      throw new assert.AssertionError({ message: `Unexpected request ${sent.length}` })
    }
    if (outcome instanceof Error) {
      throw outcome
    }
    return outcome
  }
  return { sent, createClient: () => ({ request }) }
}

/** Skip the wait before a retry. */
const noWait = async (/** @type {number} */ _ms) => {}

describe('netsuite.netsuiteRequest', () => {
  it('should return the response data and headers on success', async () => {
    const location =
      'https://example.suitetalk.api.netsuite.com/services/rest/record/v1/advIntercompanyJournalEntry/123'
    const fakeClient = {
      request: async () => ({ statusCode: 204, data: null, headers: { location } }),
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, { status: 204, data: null, headers: { location } })
  })

  it("should log NetSuite's warning headers", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const headers = { 'x-netsuite-propertyvalidation': 'Unknown field: memoo', 'x-netsuite-warning': 'Something' }
    const fakeClient = {
      request: async () => ({ statusCode: 204, data: null, headers }),
    }

    await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [
        ['NetSuite x-netsuite-propertyvalidation:', 'Unknown field: memoo'],
        ['NetSuite x-netsuite-warning:', 'Something'],
      ],
    )
  })

  it('should return an error, not throw, when the request fails', async () => {
    const fakeClient = {
      request: async () => {
        throw new Error('Invalid account reference key 999.')
      },
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, {
      error: 'Sending the request to NetSuite failed: Invalid account reference key 999.',
    })
  })

  it("should show what was thrown when it isn't an Error", async (t) => {
    t.mock.method(console, 'error', () => {})
    const fakeClient = {
      request: async () => {
        throw { code: 'E_UNKNOWN' }
      },
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, { error: "Sending the request to NetSuite failed: { code: 'E_UNKNOWN' }" })
  })

  it("should say when NetSuite's response isn't JSON", async (t) => {
    t.mock.method(console, 'error', () => {})
    const fakeClient = {
      request: async () => {
        throw new SyntaxError("Unexpected token '<'")
      },
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, {
      error:
        "Sending the request to NetSuite failed: NetSuite's response wasn't JSON, e.g. an outage page" +
        " (Unexpected token '<')",
    })
  })

  it("should ask the client for error responses, so NetSuite's details aren't lost", async () => {
    const { sent, createClient } = fakeClientReturning(response(204))

    await netsuite.netsuiteRequest(options, config, { createClient })

    assert.equal(sent[0].overrides.throwHttpErrors, false)
  })

  it("should turn off the client's own retries, which would resend the same signature", async () => {
    const { sent, createClient } = fakeClientReturning(response(204))

    await netsuite.netsuiteRequest(options, config, { createClient })

    assert.deepEqual(sent[0].overrides.retry, { limit: 0 })
  })

  it("should keep the client's own retries off, and error responses returned, whatever the caller overrides", async () => {
    const { sent, createClient } = fakeClientReturning(response(204))
    const overrides = { retry: { limit: 2 }, throwHttpErrors: true, timeout: { request: 5000 } }

    await netsuite.netsuiteRequest({ ...options, overrides }, config, { createClient })

    assert.deepEqual(sent[0].overrides, { retry: { limit: 0 }, throwHttpErrors: false, timeout: { request: 5000 } })
  })

  it("should log NetSuite's whole error response", async (t) => {
    const logged = t.mock.method(console, 'error', () => {})
    const data = { 'o:errorDetails': [{ detail: 'This record already exists.', 'o:errorCode': 'USER_ERROR' }] }
    const fakeClient = {
      request: async () => ({ statusCode: 400, data, headers: {} }),
    }

    await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(logged.mock.calls[0].arguments, ['NetSuite API Error:', 400, JSON.stringify(data)])
  })

  it("should return NetSuite's error message and code", async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = { 'o:errorDetails': [{ detail: 'This record already exists.', 'o:errorCode': 'USER_ERROR' }] }
    const fakeClient = {
      request: async () => ({ statusCode: 400, data, headers: {} }),
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, {
      error: 'NetSuite returned an error for the request: HTTP 400: This record already exists. (USER_ERROR)',
      status: 400,
    })
  })

  it('should say which field an error is about, when NetSuite does', async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = {
      'o:errorDetails': [{ detail: 'Invalid value.', 'o:errorCode': 'INVALID_VALUE', 'o:errorPath': 'currency' }],
    }
    const fakeClient = {
      request: async () => ({ statusCode: 400, data, headers: {} }),
    }

    const result = await netsuite.netsuiteRequest(options, config, { createClient: () => fakeClient })

    assert.deepEqual(result, {
      error: 'NetSuite returned an error for the request: HTTP 400: Invalid value. (INVALID_VALUE) at currency',
      status: 400,
    })
  })

  it('should skip error details that are missing', async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = { 'o:errorDetails': [null, { detail: 'Invalid value.', 'o:errorCode': 'INVALID_VALUE' }] }
    const { createClient } = fakeClientReturning(response(400, data))

    const result = await netsuite.netsuiteRequest(options, config, { createClient })

    assert.equal(result.error, 'NetSuite returned an error for the request: HTTP 400: Invalid value. (INVALID_VALUE)')
  })

  it("should not throw when NetSuite's error details aren't a list", async (t) => {
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(400, { 'o:errorDetails': 'Something went wrong' }))

    const result = await netsuite.netsuiteRequest(options, config, { createClient })

    assert.equal(result.error, 'NetSuite returned an error for the request: HTTP 400')
  })

  it("should return an error, not throw, when the client can't be set up", async (t) => {
    t.mock.method(console, 'error', () => {})

    // The real client, which can't read a config that is missing, e.g. from a secret that isn't set.
    const result = await netsuite.netsuiteRequest(options, /** @type {any} */ (undefined))

    assert.match(result.error, /^Failed to set up the NetSuite client: /)
  })
})

describe('netsuite.netsuiteRequest, after a temporary failure', () => {
  /** @type {NetsuiteRequestOptions} */
  const lookup = { method: 'GET', path: '/record/v1/account/eid:1000' }

  const recordPath = '/record/v1/advIntercompanyJournalEntry'
  /** @type {NetsuiteRequestOptions} */
  const create = { method: 'POST', path: recordPath, body: JSON.stringify({ externalId: 'T-1' }) }
  /** @type {NetsuiteRequestOptions} */
  const deletion = { method: 'DELETE', path: `${recordPath}/123` }

  const duplicate = response(400, {
    'o:errorDetails': [
      { detail: 'Error while accessing a resource. This record already exists.', 'o:errorCode': 'USER_ERROR' },
    ],
  })
  const location = 'https://example.suitetalk.api.netsuite.com/services/rest/record/v1/advintercompanyjournalentry/123'
  const existingRecord = response(200, { id: '123', links: [{ rel: 'self', href: location }] })

  it('should try again after a 429', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { sent, createClient } = fakeClientReturning(response(429), response(200, { id: '1' }))

    const result = await netsuite.netsuiteRequest(lookup, config, { createClient, wait: noWait })

    assert.deepEqual(result.data, { id: '1' })
    assert.equal(sent.length, 2)
  })

  it('should try again after a 5xx', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { sent, createClient } = fakeClientReturning(response(503), response(200, { id: '1' }))

    const result = await netsuite.netsuiteRequest(lookup, config, { createClient, wait: noWait })

    assert.deepEqual(result.data, { id: '1' })
    assert.equal(sent.length, 2)
  })

  it('should try again when the connection is lost', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const lostConnection = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
    const { sent, createClient } = fakeClientReturning(lostConnection, response(200, { id: '1' }))

    const result = await netsuite.netsuiteRequest(lookup, config, { createClient, wait: noWait })

    assert.deepEqual(result.data, { id: '1' })
    assert.equal(sent.length, 2)
  })

  it('should give up after 4 tries, saying how many it made', async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { sent, createClient } = fakeClientReturning(response(503), response(503), response(503), response(503))

    const result = await netsuite.netsuiteRequest(lookup, config, { createClient, wait: noWait })

    assert.deepEqual(result, {
      error: 'NetSuite returned an error for the request after 4 tries: HTTP 503',
      status: 503,
    })
    assert.equal(sent.length, 4)
  })

  it('should wait longer before each retry', async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(503), response(503), response(503), response(503))
    const wait = t.mock.fn(noWait)

    await netsuite.netsuiteRequest(lookup, config, { createClient, wait })

    assert.deepEqual(
      wait.mock.calls.map((call) => call.arguments[0]),
      [1000, 2000, 4000],
    )
  })

  it("should wait as long as NetSuite's Retry-After header asks", async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeClientReturning(response(429, null, { 'retry-after': '7' }), response(200))
    const wait = t.mock.fn(noWait)

    await netsuite.netsuiteRequest(lookup, config, { createClient, wait })

    assert.deepEqual(wait.mock.calls[0].arguments, [7000])
  })

  it('should not try again after an error that another try would get too', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { sent, createClient } = fakeClientReturning(response(404))

    await netsuite.netsuiteRequest(lookup, config, { createClient, wait: noWait })

    assert.equal(sent.length, 1)
  })

  it('should not try a create again without an external ID, which could make a second record', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { sent, createClient } = fakeClientReturning(response(503))

    await netsuite.netsuiteRequest({ ...create, body: '{}' }, config, { createClient, wait: noWait })

    assert.equal(sent.length, 1)
  })

  it('should try a create again with an external ID', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { sent, createClient } = fakeClientReturning(response(503), response(204, null, { location }))

    const result = await netsuite.netsuiteRequest(create, config, { createClient, wait: noWait })

    assert.deepEqual(result, { status: 204, data: null, headers: { location } })
    assert.equal(sent.length, 2)
  })

  it('should report a retried create that fails as a duplicate as an error, with a link to the record', async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(503), duplicate, existingRecord)

    const result = await netsuite.netsuiteRequest(create, config, { createClient, wait: noWait })

    assert.deepEqual(result, {
      error:
        'NetSuite returned an error for the request after 2 tries: HTTP 400: Error while accessing a resource. This record' +
        ` already exists. (USER_ERROR). An earlier try that seemed to fail may have created the record: ${location}`,
      status: 400,
    })
  })

  it('should find the record by its external ID, for the link', async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { sent, createClient } = fakeClientReturning(response(503), duplicate, existingRecord)

    await netsuite.netsuiteRequest(create, config, { createClient, wait: noWait })

    assert.deepEqual([sent[2].method, sent[2].path], ['GET', `${recordPath}/eid:T-1`])
  })

  it("should not suggest an earlier try made the record when only 429s, which NetSuite didn't process, came before", async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { sent, createClient } = fakeClientReturning(response(429), duplicate)

    const result = await netsuite.netsuiteRequest(create, config, { createClient, wait: noWait })

    assert.doesNotMatch(result.error, /may have created/)
    assert.equal(sent.length, 2)
  })

  it("should report the duplicate when the record can't be found", async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(503), duplicate, response(404))

    const result = await netsuite.netsuiteRequest(create, config, { createClient, wait: noWait })

    assert.match(result.error, /This record already exists/)
  })

  it('should report a retried delete that finds no record as deleted', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeClientReturning(response(503), response(404))

    const result = await netsuite.netsuiteRequest(deletion, config, { createClient, wait: noWait })

    assert.deepEqual(result, { status: 204, data: null, headers: {} })
  })

  it("should report a delete that finds no record as an error when only 429s, which NetSuite didn't process, came before", async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(429), response(404))

    const result = await netsuite.netsuiteRequest(deletion, config, { createClient, wait: noWait })

    assert.deepEqual(result, {
      error: 'NetSuite returned an error for the request after 2 tries: HTTP 404',
      status: 404,
    })
  })
})

describe('netsuite.netsuiteQuery', () => {
  /**
   * A fake client whose request() returns `rows` a page at a time, as NetSuite's
   * SuiteQL endpoint does, recording each request.
   *
   * @param {any[]} rows
   */
  const fakeQueryClient = (rows) => {
    /** @type {{ options: NetsuiteRequestOptions, limit: number, offset: number }[]} */
    const calls = []
    return {
      calls,
      createClient: () => ({
        request: async (/** @type {NetsuiteRequestOptions} */ requestOptions) => {
          const params = new URL(requestOptions.path, 'https://example.com/').searchParams
          const limit = Number(params.get('limit'))
          const offset = Number(params.get('offset'))
          calls.push({ options: requestOptions, limit, offset })
          return /** @type {any} */ ({
            statusCode: 200,
            headers: {},
            data: { items: rows.slice(offset, offset + limit), hasMore: offset + limit < rows.length },
          })
        },
      }),
    }
  }

  /** @param {number} count */
  const makeRows = (count) => Array.from({ length: count }, (_, id) => ({ id }))

  const pageOf = (/** @type {any[]} */ items, hasMore = false) => response(200, { items, hasMore })

  it('should fetch every page when not given a limit', async () => {
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.deepEqual(result, { rows: makeRows(2500), hasMore: false })
    assert.deepEqual(
      calls.map(({ limit, offset }) => [limit, offset]),
      [
        [1000, 0],
        [1000, 1000],
        [1000, 2000],
      ],
    )
  })

  it('should return at most `limit` rows, saying NetSuite has more', async () => {
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 1500, createClient })

    assert.deepEqual(result, { rows: makeRows(1500), hasMore: true })
    assert.equal(calls.length, 2)
  })

  it('should say NetSuite has more when the last page goes past the limit', async () => {
    const { createClient } = fakeQueryClient(makeRows(1800))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 1500, createClient })

    assert.equal(result.rows.length, 1500)
    assert.equal(result.hasMore, true)
  })

  it("should not say NetSuite has more when the rows are exactly the limit and there aren't more", async () => {
    const { createClient } = fakeQueryClient(makeRows(1000))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 1000, createClient })

    assert.deepEqual(result, { rows: makeRows(1000), hasMore: false })
  })

  it('should not warn when it stops at the limit it was given', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(2500))

    await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 1500, createClient })

    assert.equal(warn.mock.callCount(), 0)
  })

  it('should use smaller pages when the limit is under 1000', async () => {
    const { calls, createClient } = fakeQueryClient(makeRows(10))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 1, createClient })

    assert.deepEqual(result, { rows: [{ id: 0 }], hasMore: true })
    assert.deepEqual(
      calls.map(({ limit }) => limit),
      [1],
    )
  })

  it('should stop fetching pages after the timeout, saying NetSuite has more', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { timeoutSeconds: 0, createClient })

    assert.deepEqual(result, { rows: makeRows(1000), hasMore: true })
    assert.equal(calls.length, 1)
  })

  it('should warn when the timeout leaves rows out', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(2500))

    await netsuite.netsuiteQuery('SELECT id FROM customer', config, { timeoutSeconds: 0, createClient })

    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [['SuiteQL query stopped after 0s with 1000 row(s), leaving out the rest']],
    )
  })

  it("should not say it stopped after the timeout when it didn't need another page", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(10))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { timeoutSeconds: 0, createClient })

    assert.deepEqual(result, { rows: makeRows(10), hasMore: false })
    assert.equal(warn.mock.callCount(), 0)
  })

  it("should stop at NetSuite's limit of 100,000 rows, saying NetSuite has more", async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(100500))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.equal(result.rows.length, 100000)
    assert.equal(result.hasMore, true)
    assert.equal(calls.length, 100)
  })

  it("should warn when NetSuite's limit of 100,000 rows leaves rows out", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(100500))

    await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [["SuiteQL query stopped at NetSuite's limit of 100000 rows, leaving out the rest"]],
    )
  })

  it("should warn when NetSuite's limit of 100,000 rows is lower than the limit it was given", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(100500))

    await netsuite.netsuiteQuery('SELECT id FROM customer', config, { limit: 200000, createClient })

    assert.equal(warn.mock.callCount(), 1)
  })

  it('should send the query as JSON, line breaks, tabs, quotes and all', async () => {
    const { calls, createClient } = fakeQueryClient([])
    const query = 'SELECT id\n\tFROM customer\r\nWHERE name = \'A "B"\''

    await netsuite.netsuiteQuery(query, config, { createClient })

    assert.deepEqual(calls[0].options, {
      method: 'POST',
      path: 'query/v1/suiteql?limit=1000&offset=0',
      body: JSON.stringify({ q: query }),
      overrides: { throwHttpErrors: false, retry: { limit: 0 } },
    })
  })

  it('should fetch a page again after a temporary failure', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { sent, createClient } = fakeClientReturning(response(503), pageOf([{ id: 1 }]))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient, wait: noWait })

    assert.deepEqual(result, { rows: [{ id: 1 }], hasMore: false })
    assert.equal(sent.length, 2)
  })

  it("should return NetSuite's error details and status when the query fails", async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = {
      'o:errorDetails': [
        { detail: 'Invalid search query.', 'o:errorCode': 'INVALID_PARAMETER' },
        { detail: 'Unknown field: nope.', 'o:errorCode': 'INVALID_PARAMETER' },
      ],
    }
    const { createClient } = fakeClientReturning(response(400, data))

    const result = await netsuite.netsuiteQuery('SELECT nope FROM customer', config, { createClient })

    assert.deepEqual(result, {
      error:
        'NetSuite returned an error for the SuiteQL query: HTTP 400: Invalid search query. (INVALID_PARAMETER)' +
        ': Unknown field: nope. (INVALID_PARAMETER)',
      status: 400,
    })
  })

  it('should return only the error when a later page fails, not the rows fetched before it', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(pageOf(makeRows(1000), true), response(400))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.deepEqual(result, { error: 'NetSuite returned an error for the SuiteQL query: HTTP 400', status: 400 })
  })

  it('should return an error, not throw, when the request fails', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(new Error('socket hang up'))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.deepEqual(result, { error: 'Sending the SuiteQL query to NetSuite failed: socket hang up' })
  })

  it("should return an error, not throw, when the client can't be set up", async (t) => {
    t.mock.method(console, 'error', () => {})

    // The real client, which can't read a config that is missing, e.g. from a secret that isn't set.
    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', /** @type {any} */ (undefined))

    assert.match(result.error, /^Failed to set up the NetSuite client: /)
  })

  it("should say when NetSuite's response isn't JSON", async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const notJson = new SyntaxError("Unexpected token '<'")
    const { createClient } = fakeClientReturning(notJson, notJson, notJson, notJson)

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient, wait: noWait })

    assert.deepEqual(result, {
      error:
        "Sending the SuiteQL query to NetSuite failed after 4 tries: NetSuite's response wasn't JSON, e.g. an outage page" +
        " (Unexpected token '<')",
    })
  })

  it('should return an error when the response has no list of rows', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { createClient } = fakeClientReturning(response(204))

    const result = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.deepEqual(result, {
      error: "NetSuite's response to the SuiteQL query had no list of rows (HTTP 204)",
      status: 204,
    })
  })
})
