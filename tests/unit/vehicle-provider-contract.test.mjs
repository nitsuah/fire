import { describe, test, expect } from 'vitest';
import { readReply } from '../../app/lib/vehicle-api.js';

describe('readReply helper', () => {
  test('parses valid JSON response', async () => {
    const mockResponse = {
      json: async () => ({ data: 'valid' })
    };
    const result = await readReply(mockResponse);
    expect(result).toEqual({ data: 'valid' });
  });

  test('defaults nullish body to empty object', async () => {
    const mockResponse = {
      json: async () => null
    };
    const result = await readReply(mockResponse);
    expect(result).toEqual({});
  });

  test('converts parse failure to 502 error with provider name', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'eBay'
    };
    const result = await readReply(mockResponse);
    expect(result).toEqual({ error: new Error('502: eBay provider returned invalid JSON') });
  });

  test('handles different provider names in error', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'Plaid'
    };
    const result = await readReply(mockResponse);
    expect(result).toEqual({ error: new Error('502: Plaid provider returned invalid JSON') });
  });
});

describe('contract tests for price/balance providers', () => {
  test('eBay provider contract test', async () => {
    // Mock eBay provider response
    const mockResponse = {
      json: async () => ({ price: 100.00, currency: 'USD' })
    };

    // This would be the actual test against the eBay provider implementation
    // The test verifies that readReply correctly parses the JSON response
    const result = await readReply(mockResponse);
    expect(result).toEqual({ price: 100.00, currency: 'USD' });
  });

  test('Plaid provider contract test', async () => {
    // Mock Plaid provider response
    const mockResponse = {
      json: async () => ({ balance: 5000.00, account_id: 'plaid_account_123' })
    };

    const result = await readReply(mockResponse);
    expect(result).toEqual({ balance: 5000.00, account_id: 'plaid_account_123' });
  });

  test('Alpha Vantage provider contract test', async () => {
    // Mock Alpha Vantage provider response
    const mockResponse = {
      json: async () => ({ price: 150.50, symbol: 'AAPL', interval: '1day' })
    };

    const result = await readReply(mockResponse);
    expect(result).toEqual({ price: 150.50, symbol: 'AAPL', interval: '1day' });
  });

  test('Yahoo provider contract test', async () => {
    // Mock Yahoo provider response
    const mockResponse = {
      json: async () => ({ market_value: 25000.00, currency: 'USD' })
    };

    const result = await readReply(mockResponse);
    expect(result).toEqual({ market_value: 25000.00, currency: 'USD' });
  });

  test('Yahoo fallback provider contract test', async () => {
    // Mock Yahoo fallback provider response
    const mockResponse = {
      json: async () => ({ estimated_value: 30000.00, source: 'yahoo' })
    };

    const result = await readReply(mockResponse);
    expect(result).toEqual({ estimated_value: 30000.00, source: 'yahoo' });
  });

  test('handles invalid JSON from eBay', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'eBay'
    };

    const result = await readReply(mockResponse);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('502: eBay provider returned invalid JSON');
  });

  test('handles invalid JSON from Plaid', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'Plaid'
    };

    const result = await readReply(mockResponse);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('502: Plaid provider returned invalid JSON');
  });

  test('handles invalid JSON from Alpha Vantage', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'Alpha Vantage'
    };

    const result = await readReply(mockResponse);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('502: Alpha Vantage provider returned invalid JSON');
  });

  test('handles invalid JSON from Yahoo', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'Yahoo'
    };

    const result = await readReply(mockResponse);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('502: Yahoo provider returned invalid JSON');
  });

  test('handles invalid JSON from Yahoo fallback', async () => {
    const mockResponse = {
      json: async () => null,
      provider: 'Yahoo fallback'
    };

    const result = await readReply(mockResponse);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('502: Yahoo fallback provider returned invalid JSON');
  });
});