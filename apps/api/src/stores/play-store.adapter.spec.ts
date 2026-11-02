import { importEsm } from './http';
import { PlayStoreAdapter } from './play-store.adapter';
import { StoreHttpError } from './store.types';

jest.mock('./http', () => ({ importEsm: jest.fn() }));

describe('PlayStoreAdapter.suggest', () => {
  const locale = { country: 'ca', lang: 'en' };
  const suggest = jest.fn();

  beforeAll(() => {
    (importEsm as jest.Mock).mockResolvedValue({ default: { suggest } });
  });

  it('returns the suggestions from the store', async () => {
    suggest.mockResolvedValueOnce(['mileage tracker']);
    await expect(new PlayStoreAdapter().suggest('mile', locale)).resolves.toEqual(['mileage tracker']);
  });

  it('treats the scraper crash on an empty response as no suggestions', async () => {
    suggest.mockRejectedValueOnce(new TypeError("Cannot read properties of null (reading 'map')"));
    await expect(new PlayStoreAdapter().suggest('xqzv', locale)).resolves.toEqual([]);
  });

  it('still reports other parse failures, so a changed page reaches the health log', async () => {
    suggest.mockRejectedValueOnce(new TypeError("Cannot read properties of undefined (reading 'map')"));
    await expect(new PlayStoreAdapter().suggest('mile', locale)).rejects.toBeInstanceOf(StoreHttpError);
  });
});
