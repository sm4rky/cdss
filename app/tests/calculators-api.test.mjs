import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { apiClient } from '@/api/api-client.ts';
import { getPublicCalculators } from '@/api/calculators.api.ts';

const originalAdapter = apiClient.defaults.adapter;
const calculator = {
  id: '953bc1cf-de85-4467-a876-7fa341e8ac6c',
  name: 'IBCS',
  calculatorVersionId: 'e26144ba-a1eb-4c91-8096-b2c182bba3cb',
  version: 3,
  modelVersionId: '1cda36d7-1881-4db3-991b-e27cc5570f2a',
};

afterEach(() => { apiClient.defaults.adapter = originalAdapter; });

test('public calculators use the shared client without credentials and validate the response', async () => {
  const controller = new AbortController();
  apiClient.defaults.adapter = async (config) => {
    assert.equal(config.url, '/calculators/public');
    assert.equal(config.method, 'get');
    assert.equal(config.headers.get('Authorization'), undefined);
    assert.equal(config.signal, controller.signal);
    return { data: [calculator], status: 200, statusText: '', headers: {}, config };
  };
  assert.deepEqual(await getPublicCalculators(controller.signal), [calculator]);
});

for (const [field, value] of [
  ['id', 'not-a-uuid'],
  ['calculatorVersionId', 3],
  ['modelVersionId', null],
  ['version', 1.5],
]) {
  test(`public response rejects invalid ${field}`, async () => {
    apiClient.defaults.adapter = async (config) => ({ data: [{ ...calculator, [field]: value }], status: 200, statusText: '', headers: {}, config });
    await assert.rejects(getPublicCalculators(), { name: 'ZodError' });
  });
}
