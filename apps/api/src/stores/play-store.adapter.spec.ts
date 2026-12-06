import { importEsm } from './http';
import { PlayStoreAdapter } from './play-store.adapter';
import { StoreHttpError } from './store.types';

jest.mock('./http', () => ({ importEsm: jest.fn() }));

// The adapter loads the scraper once and keeps it, so one mock has to serve every test.
const suggest = jest.fn();
const app = jest.fn();
const locale = { country: 'ca', lang: 'en' };

beforeAll(() => {
  (importEsm as jest.Mock).mockResolvedValue({ default: { suggest, app } });
});

describe('PlayStoreAdapter.suggest', () => {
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

describe('PlayStoreAdapter.app', () => {
  const listing = { appId: 'com.example.app', title: 'Example', description: 'Plain text.', screenshots: [] };

  it('turns the HTML short description and release notes into plain text', async () => {
    app.mockResolvedValueOnce({
      ...listing,
      summary: 'Tips &amp; tricks: don&#39;t miss a trip',
      recentChanges: '- Settings &gt; Locations<br>- Faster sync<br/>• <b>New</b> badges',
    });
    const d = await new PlayStoreAdapter().app('com.example.app', locale);
    expect(d.subtitle).toBe("Tips & tricks: don't miss a trip");
    expect(d.releaseNotes).toBe('- Settings > Locations\n- Faster sync\n• New badges');
  });

  it('keeps missing fields empty', async () => {
    app.mockResolvedValueOnce(listing);
    const d = await new PlayStoreAdapter().app('com.example.app', locale);
    expect(d.subtitle).toBeNull();
    expect(d.releaseNotes).toBeNull();
  });
});
