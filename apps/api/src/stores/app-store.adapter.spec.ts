import { extractSubtitle, parseHints } from './app-store.adapter';

describe('App Store parsing', () => {
  it('parses autocomplete hints from the plist response', () => {
    const plist = `<?xml version="1.0"?><plist><dict><key>hints</key><array>
      <dict><key>term</key><string>habit tracker</string><key>url</key><string>x</string></dict>
      <dict><key>term</key><string>habits &amp; goals</string></dict>
    </array></dict></plist>`;
    expect(parseHints(plist)).toEqual(['habit tracker', 'habits & goals']);
  });

  it('extracts the subtitle from the classic page markup', () => {
    const html = '<h2 class="product-header__subtitle app-header__subtitle">\n  Build habits &amp; goals\n</h2>';
    expect(extractSubtitle(html)).toBe('Build habits & goals');
  });

  it('extracts the subtitle from embedded JSON', () => {
    expect(extractSubtitle('<script>{"name":"X","subtitle":"Daily \\"focus\\" timer"}</script>')).toBe('Daily "focus" timer');
  });

  it('reads the subtitle from the page header, not from recommended apps further down', () => {
    const html = '<h1><span>My App</span></h1> <p class="subtitle svelte-x">Score Your Habits</p> <span class="subtitle">Other</span>{"subtitle":"Other"}';
    expect(extractSubtitle(html)).toBe('Score Your Habits');
  });

  it("returns null rather than a recommended app's subtitle when the app has none", () => {
    const html = '<h1>My App</h1> <p class="attributes">Free</p> <span class="subtitle">Other</span>{"subtitle":"Other"}';
    expect(extractSubtitle(html)).toBeNull();
  });

  it('returns null when there is no subtitle', () => {
    expect(extractSubtitle('<html><body>nothing</body></html>')).toBeNull();
  });
});
