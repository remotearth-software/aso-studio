-- Google Play sends the short description and release notes as HTML ("Tips &amp; tricks<br>...").
-- Earlier versions stored that markup as-is. The adapter now converts it to plain text (htmlToText in
-- apps/api/src/stores/html-text.ts), so stored values get the same conversion. Without it the next
-- capture would log every Play app's short description and release notes as changed.
-- content_hash is left alone: it only lets a capture skip the field-by-field comparison.
CREATE FUNCTION aso_html_to_text(html text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text;
  result text := '';
  ref text;
  pos int;
  code int;
BEGIN
  IF html IS NULL THEN
    RETURN NULL;
  END IF;
  s := regexp_replace(html, '<br\s*/?>', E'\n', 'gi');
  s := regexp_replace(s, '</?[a-z][^>]*>', '', 'gi');
  -- Decode character references left to right in one pass, so "&amp;lt;" becomes "&lt;", not "<".
  LOOP
    ref := substring(s from '&(?:amp|lt|gt|quot|apos|nbsp|#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6});');
    EXIT WHEN ref IS NULL;
    pos := strpos(s, ref);
    code := CASE
      WHEN ref ~ '^&#[xX]' THEN ('x' || lpad(substr(ref, 4, length(ref) - 4), 8, '0'))::bit(32)::int
      WHEN ref ~ '^&#' THEN substr(ref, 3, length(ref) - 3)::int
    END;
    result := result || left(s, pos - 1) || CASE ref
      WHEN '&amp;' THEN '&'
      WHEN '&lt;' THEN '<'
      WHEN '&gt;' THEN '>'
      WHEN '&quot;' THEN '"'
      WHEN '&apos;' THEN ''''
      WHEN '&nbsp;' THEN chr(160)
      ELSE CASE WHEN code BETWEEN 1 AND 1114111 AND code NOT BETWEEN 55296 AND 57343 THEN chr(code) ELSE ref END
    END;
    s := substr(s, pos + length(ref));
  END LOOP;
  RETURN btrim(result || s, E' \t\n\r');
END;
$$;
--> statement-breakpoint
UPDATE app_snapshots s
SET subtitle = aso_html_to_text(s.subtitle), release_notes = aso_html_to_text(s.release_notes)
FROM apps a
WHERE a.id = s.app_id AND a.store = 'ANDROID' AND (s.subtitle ~ '[<&]' OR s.release_notes ~ '[<&]');
--> statement-breakpoint
UPDATE app_changes c
SET old_value = aso_html_to_text(c.old_value), new_value = aso_html_to_text(c.new_value)
FROM apps a
WHERE a.id = c.app_id AND a.store = 'ANDROID' AND c.field IN ('subtitle', 'releaseNotes')
  AND (c.old_value ~ '[<&]' OR c.new_value ~ '[<&]');
--> statement-breakpoint
-- A change that differed only in markup is no change at all.
DELETE FROM app_changes c
USING apps a
WHERE a.id = c.app_id AND a.store = 'ANDROID' AND c.field IN ('subtitle', 'releaseNotes')
  AND c.old_value IS NOT DISTINCT FROM c.new_value;
--> statement-breakpoint
DROP FUNCTION aso_html_to_text(text);
