import { serializeJsonLd } from '@/lib/seo/schema';

/**
 * Server-safe JSON-LD script renderer. Always escapes `<` via serializeJsonLd
 * so serialized data can never terminate the enclosing <script> tag.
 */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
