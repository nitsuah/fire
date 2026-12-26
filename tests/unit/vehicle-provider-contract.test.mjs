import { vi, describe, it, expect, afterEach } from 'vitest';
import { decodeVin, estimateVehicleValue } from '../../app/lib/vehicle-api.js';

const VIN = '1HGCM82633A004352';

// Sample replies in the shape each provider returns.
const NHTSA_SAMPLE = `{"Count":1,"Message":"Results returned successfully",
"Results":[{"Make":"HONDA","Model":"Accord","ModelYear":"2003","Trim":"EX-V6",
"BodyClass":"Coupe","FuelTypePrimary":"Gasoline","DisplacementL":"2.998832712",
"ErrorCode":"0","ErrorText":"0 - VIN decoded clean."}]}`;
const VINAUDIT_SAMPLE = `{"vin":"${VIN}","success":true,"id":"2003_honda_accord",
"count":42,"mean":5200,"prices":{"average":5200.456,"below":4300,"above":6100}}`;
const HTML_PAGE = '<html><body>Service Unavailable</body></html>';

const reply = (body) => new Response(body, { status: 200 });

function stubProviders({ nhtsa = NHTSA_SAMPLE, vinaudit = VINAUDIT_SAMPLE }) {
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url) => {
            if (String(url).startsWith('https://vpic.nhtsa.dot.gov/'))
                return reply(nhtsa);
            if (String(url).startsWith('https://marketvalue.vinaudit.com/'))
                return reply(vinaudit);
            throw new Error(`unexpected fetch: ${url}`);
        }),
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

// Set both, so an inherited VEHICLE_VALUE_PROVIDER cannot skip the lookup.
function useVinAudit() {
    vi.stubEnv('VEHICLE_VALUE_PROVIDER', 'vinaudit');
    vi.stubEnv('VINAUDIT_API_KEY', 'test-key');
}

describe('NHTSA contract', () => {
    it('maps the recorded reply', async () => {
        stubProviders({});
        expect(await decodeVin(VIN)).toEqual({
            make: 'HONDA',
            model: 'Accord',
            year: 2003,
            trim: 'EX-V6',
            bodyStyle: 'Coupe',
            fuelType: 'Gasoline',
            engineSize: '2.998832712L',
            errorCode: '0',
            errorText: '0 - VIN decoded clean.',
        });
    });

    it.each([
        ['an HTML page', HTML_PAGE],
        ['an empty body', ''],
    ])('turns %s into a 502', async (_label, body) => {
        stubProviders({ nhtsa: body });
        await expect(decodeVin(VIN)).rejects.toMatchObject({
            status: 502,
            message: 'NHTSA returned an unreadable reply',
        });
    });

    it('turns a JSON null into a 502', async () => {
        stubProviders({ nhtsa: 'null' });
        await expect(decodeVin(VIN)).rejects.toMatchObject({ status: 502 });
    });
});

describe('VinAudit contract', () => {
    it('maps the recorded reply', async () => {
        useVinAudit();
        stubProviders({});
        const { market } = await estimateVehicleValue({ vin: VIN });
        expect(market).toMatchObject({
            value: 5200.46,
            low: 4300,
            high: 6100,
            count: 42,
            source: 'vinaudit',
        });
    });

    it('reports an unreadable reply without the upstream text', async () => {
        useVinAudit();
        stubProviders({ vinaudit: HTML_PAGE });
        const { market } = await estimateVehicleValue({ vin: VIN });
        expect(market).toEqual({
            estimated: false,
            source: 'vinaudit',
            error: 'VinAudit returned an unreadable reply',
        });
    });
});
