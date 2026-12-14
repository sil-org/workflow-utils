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

describe('netsuite.netsuiteRequest', () => {
  it('should return the response data and headers on success', async () => {
    const location =
      'https://example.suitetalk.api.netsuite.com/services/rest/record/v1/advIntercompanyJournalEntry/123'
    const fakeClient = {
      request: async () => ({ statusCode: 204, data: null, headers: { location } }),
    }

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, { data: null, headers: { location } })
  })

  it("should log NetSuite's warning headers", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const headers = { 'x-netsuite-propertyvalidation': 'Unknown field: memoo', 'x-netsuite-warning': 'Something' }
    const fakeClient = {
      request: async () => ({ statusCode: 204, data: null, headers }),
    }

    await netsuite.netsuiteRequest(options, config, () => fakeClient)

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

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, {
      error: 'Failed to execute NetSuite request: Invalid account reference key 999.',
    })
  })

  it("should show what was thrown when it isn't an Error", async (t) => {
    t.mock.method(console, 'error', () => {})
    const fakeClient = {
      request: async () => {
        throw { code: 'E_UNKNOWN' }
      },
    }

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, { error: "Failed to execute NetSuite request: { code: 'E_UNKNOWN' }" })
  })

  it("should say when NetSuite's response isn't JSON", async (t) => {
    t.mock.method(console, 'error', () => {})
    const fakeClient = {
      request: async () => {
        throw new SyntaxError("Unexpected token '<'")
      },
    }

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, {
      error:
        "Failed to execute NetSuite request: NetSuite's response wasn't JSON, e.g. an outage page" +
        " (Unexpected token '<')",
    })
  })

  it("should ask the client for error responses, so NetSuite's details aren't lost", async () => {
    let sentOptions
    const fakeClient = {
      request: async (/** @type {any} */ requestOptions) => {
        sentOptions = requestOptions
        return { statusCode: 204, data: null, headers: {} }
      },
    }

    await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(sentOptions, { ...options, overrides: { throwHttpErrors: false } })
  })

  it("should log NetSuite's whole error response", async (t) => {
    const logged = t.mock.method(console, 'error', () => {})
    const data = { 'o:errorDetails': [{ detail: 'This record already exists.', 'o:errorCode': 'USER_ERROR' }] }
    const fakeClient = {
      request: async () => ({ statusCode: 400, data, headers: {} }),
    }

    await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(logged.mock.calls[0].arguments, ['NetSuite API Error:', 400, JSON.stringify(data)])
  })

  it("should return NetSuite's error message and code", async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = { 'o:errorDetails': [{ detail: 'This record already exists.', 'o:errorCode': 'USER_ERROR' }] }
    const fakeClient = {
      request: async () => ({ statusCode: 400, data, headers: {} }),
    }

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, {
      error: 'Failed to execute NetSuite request: HTTP 400: This record already exists. (USER_ERROR)',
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

    const result = await netsuite.netsuiteRequest(options, config, () => fakeClient)

    assert.deepEqual(result, {
      error: 'Failed to execute NetSuite request: HTTP 400: Invalid value. (INVALID_VALUE) at currency',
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

  it('should fetch every page, with no warning', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient })

    assert.equal(rows.length, 2500)
    assert.deepEqual(
      calls.map(({ limit, offset }) => [limit, offset]),
      [
        [1000, 0],
        [1000, 1000],
        [1000, 2000],
      ],
    )
    assert.equal(warn.mock.callCount(), 0)
  })

  it('should return at most maxRecords rows, warning that NetSuite has more', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { maxRecords: 1500, createClient })

    assert.equal(rows.length, 1500)
    assert.equal(calls.length, 2)
    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [['SuiteQL query stopped at its limit of 1500 row(s), leaving out the rest']],
    )
  })

  it('should warn when the last page goes past maxRecords', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(1800))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { maxRecords: 1500, createClient })

    assert.equal(rows.length, 1500)
    assert.equal(warn.mock.callCount(), 1)
  })

  it('should not warn when the rows are exactly maxRecords', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(1000))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { maxRecords: 1000, createClient })

    assert.equal(rows.length, 1000)
    assert.equal(warn.mock.callCount(), 0)
  })

  it('should use smaller pages when maxRecords is under 1000', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(10))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { maxRecords: 1, createClient })

    assert.deepEqual(rows, [{ id: 0 }])
    assert.deepEqual(
      calls.map(({ limit }) => limit),
      [1],
    )
  })

  it('should stop fetching pages after the timeout', async (t) => {
    t.mock.method(console, 'warn', () => {})
    const { calls, createClient } = fakeQueryClient(makeRows(2500))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { timeoutSeconds: 0, createClient })

    assert.equal(rows.length, 1000)
    assert.equal(calls.length, 1)
  })

  it("should not say it stopped after the timeout when it didn't need another page", async (t) => {
    const warn = t.mock.method(console, 'warn', () => {})
    const { createClient } = fakeQueryClient(makeRows(10))

    const rows = await netsuite.netsuiteQuery('SELECT id FROM customer', config, { timeoutSeconds: 0, createClient })

    assert.equal(rows.length, 10)
    assert.equal(warn.mock.callCount(), 0)
  })

  it("should say when NetSuite's response isn't JSON", async (t) => {
    t.mock.method(console, 'error', () => {})
    const createClient = () => ({
      request: async () => {
        throw new SyntaxError("Unexpected token '<'")
      },
    })

    await assert.rejects(netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient }), {
      message:
        "Failed to execute SuiteQL query: NetSuite's response wasn't JSON, e.g. an outage page" +
        " (Unexpected token '<')",
    })
  })

  it('should throw when the response has no rows', async (t) => {
    t.mock.method(console, 'error', () => {})
    const createClient = () => ({
      request: async () => /** @type {any} */ ({ statusCode: 204, data: null, headers: {} }),
    })

    await assert.rejects(netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient }), {
      message: 'Failed to execute SuiteQL query: HTTP 204, with no rows in the response',
    })
  })

  it('should send the query as JSON, line breaks, tabs, quotes and all', async () => {
    const { calls, createClient } = fakeQueryClient([])
    const query = 'SELECT id\n\tFROM customer\r\nWHERE name = \'A "B"\''

    await netsuite.netsuiteQuery(query, config, { createClient })

    assert.deepEqual(calls[0].options, {
      method: 'POST',
      path: 'query/v1/suiteql?limit=1000&offset=0',
      body: JSON.stringify({ q: query }),
      overrides: { throwHttpErrors: false },
    })
  })

  it("should throw with NetSuite's error details when the query fails", async (t) => {
    t.mock.method(console, 'error', () => {})
    const data = {
      'o:errorDetails': [
        { detail: 'Invalid search query.', 'o:errorCode': 'INVALID_PARAMETER' },
        { detail: 'Unknown field: nope.', 'o:errorCode': 'INVALID_PARAMETER' },
      ],
    }
    const createClient = () => ({
      request: async () => /** @type {any} */ ({ statusCode: 400, data, headers: {} }),
    })

    await assert.rejects(netsuite.netsuiteQuery('SELECT nope FROM customer', config, { createClient }), {
      message:
        'Failed to execute SuiteQL query: HTTP 400: Invalid search query. (INVALID_PARAMETER)' +
        ': Unknown field: nope. (INVALID_PARAMETER)',
    })
  })

  it('should throw when the request fails', async (t) => {
    t.mock.method(console, 'error', () => {})
    const cause = new Error('socket hang up')
    const createClient = () => ({
      request: async () => {
        throw cause
      },
    })

    await assert.rejects(netsuite.netsuiteQuery('SELECT id FROM customer', config, { createClient }), {
      message: 'Failed to execute SuiteQL query: socket hang up',
      cause,
    })
  })
})
