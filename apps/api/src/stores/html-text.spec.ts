import { decodeEntities, htmlToText } from './html-text';

describe('decodeEntities', () => {
  it('decodes named, decimal and hex references', () => {
    expect(decodeEntities('A &amp; B &lt;3 &quot;x&quot; it&#39;s &#x2014; &apos;y&apos;')).toBe('A & B <3 "x" it\'s — \'y\'');
  });

  it('decodes in a single pass', () => {
    expect(decodeEntities('&amp;lt;b&amp;gt; and &#38;amp;')).toBe('&lt;b&gt; and &amp;');
  });

  it('leaves unknown names and invalid code points alone', () => {
    expect(decodeEntities('&copy; &#0; &#xD800; &#99999999; AT&T')).toBe('&copy; &#0; &#xD800; &#99999999; AT&T');
  });
});

describe('htmlToText', () => {
  it('turns line breaks into newlines and drops other tags', () => {
    expect(htmlToText('<p>One<br>Two<BR/>Three<br />Four</p>')).toBe('One\nTwo\nThree\nFour');
  });

  it('keeps text that only looks like markup', () => {
    expect(htmlToText('I &lt;3 it, a < b, 5<6')).toBe('I <3 it, a < b, 5<6');
  });

  it('decodes after stripping, so escaped tags survive as text', () => {
    expect(htmlToText('Use &lt;b&gt; for bold')).toBe('Use <b> for bold');
  });

  it('trims surrounding whitespace', () => {
    expect(htmlToText('  <br>Hello<br>  ')).toBe('Hello');
  });
});
