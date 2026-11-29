import { describe, expect, it, vi } from 'vitest';

const createSignedUrlMock = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createServiceSupabaseClient: () => ({
    storage: {
      from: () => ({
        createSignedUrl: createSignedUrlMock,
      }),
    },
  }),
}));

import { buildReferenceContextBundle, resolveOwnedImageAssets } from './agent-bridge';

function mockSupabaseForBridge(options: {
  files: Array<Record<string, unknown>>;
  chunks: Array<Record<string, unknown>>;
}) {
  return {
    from: (table: string) => {
      if (table === 'r1_files') {
        const filters: Record<string, unknown> = {};
        const query: any = {
          select: () => query,
          in: (col: string, vals: string[]) => {
            filters[`in:${col}`] = new Set(vals);
            return query;
          },
          eq: (col: string, val: unknown) => {
            filters[col] = val;
            return query;
          },
          is: () => query,
          then: (resolve: (val: { data: any }) => void) => {
            const matched = options.files.filter((f) => {
              const idSet = filters['in:id'] as Set<string> | undefined;
              if (idSet && !idSet.has(String(f.id))) return false;
              if (filters.owner_id !== undefined && f.owner_id !== filters.owner_id) return false;
              if (filters.kind !== undefined && f.kind !== filters.kind) return false;
              return true;
            });
            resolve({ data: matched });
          },
        };
        return query;
      }

      if (table === 'r1_file_chunks') {
        const filters: Record<string, unknown> = {};
        const query: any = {
          select: () => query,
          in: () => query,
          eq: (col: string, val: unknown) => {
            filters[col] = val;
            return query;
          },
          order: () => query,
          limit: () => query,
          then: (resolve: (val: { data: any }) => void) => {
            const matched = options.chunks.filter((c) => {
              if (filters.file_id !== undefined && c.file_id !== filters.file_id) return false;
              return true;
            });
            resolve({ data: matched });
          },
        };
        return query;
      }

      return {
        select: () => ({
          eq: () => ({
            then: (resolve: (val: { data: any[] }) => void) => resolve({ data: [] }),
          }),
        }),
      };
    },
  } as any;
}

describe('agent-bridge source bundle & assetId allowlist', () => {
  it('preserves extracted tables alongside stored chunks, signs owned images, and separates sections', async () => {
    createSignedUrlMock.mockReset().mockResolvedValue({
      data: { signedUrl: 'https://signed.example.com/chart-hero.png?token=abc' },
      error: null,
    });

    const supabase = mockSupabaseForBridge({
      files: [
        {
          id: 'file-csv-1',
          owner_id: 'user-1',
          original_name: 'metrics.csv',
          mime_type: 'text/csv',
          kind: 'spreadsheet',
          object_key: 'u1/metrics.csv',
          extraction_status: 'ready',
          metadata: {},
        },
        {
          id: 'img-1',
          owner_id: 'user-1',
          original_name: 'lab-photo.png',
          mime_type: 'image/png',
          kind: 'image',
          object_key: 'u1/lab-photo.png',
          extraction_status: 'ready',
          metadata: {},
        },
        {
          id: 'foreign-img',
          owner_id: 'other-user',
          original_name: 'secret.png',
          mime_type: 'image/png',
          kind: 'image',
          object_key: 'other/secret.png',
          extraction_status: 'ready',
          metadata: {},
        },
      ],
      chunks: [
        {
          id: 'c1',
          file_id: 'file-csv-1',
          chunk_index: 0,
          text: 'Quarter | RevenueM\nQ1 | 12.4\nQ2 | 16.8',
          section_heading: 'Quarterly Summary',
          page_number: 1,
          token_count: 18,
          metadata: {
            table: {
              sheetName: 'Quarterly Summary',
              headers: ['Quarter', 'RevenueM'],
              rows: [
                ['Q1', 12.4],
                ['Q2', 16.8],
              ],
              columnTypes: ['text', 'number'],
            },
          },
        },
        {
          id: 'c2',
          file_id: 'img-1',
          chunk_index: 0,
          text: 'Image: lab-photo.png (1600×900)',
          section_heading: null,
          page_number: null,
          token_count: 8,
          metadata: {},
        },
      ],
    });

    const bundle = await buildReferenceContextBundle(supabase, 'user-1', {
      fileIds: ['file-csv-1', 'img-1', 'foreign-img'],
      taskQuery: 'quarterly revenue summary',
    });

    expect(bundle.sources.map((s) => s.fileId)).toEqual(['file-csv-1', 'img-1']);
    expect(bundle.visualAssets).toHaveLength(1);
    expect(bundle.visualAssets[0]).toMatchObject({
      assetId: 'img-1',
      fileName: 'lab-photo.png',
      width: 1600,
      height: 900,
      signedUrl: 'https://signed.example.com/chart-hero.png?token=abc',
    });
    expect(bundle.tables.length).toBeGreaterThanOrEqual(1);
    expect(bundle.promptSection).toContain('AUTHORITATIVE SOURCE MATERIAL');
    expect(bundle.promptSection).toContain('VERIFIED UPLOADED VISUAL ASSETS');
    expect(bundle.promptSection).toContain('assetId="img-1"');
    expect(bundle.promptSection).not.toContain('secret.png');
  });

  it('resolveOwnedImageAssets returns signed URLs only for owned image records', async () => {
    createSignedUrlMock.mockReset().mockResolvedValue({
      data: { signedUrl: 'https://signed.example.com/owned.png' },
      error: null,
    });

    const supabase = mockSupabaseForBridge({
      files: [
        {
          id: 'owned-img',
          owner_id: 'user-1',
          original_name: 'owned.png',
          mime_type: 'image/png',
          kind: 'image',
          object_key: 'u1/owned.png',
        },
        {
          id: 'other-img',
          owner_id: 'user-2',
          original_name: 'other.png',
          mime_type: 'image/png',
          kind: 'image',
          object_key: 'u2/other.png',
        },
      ],
      chunks: [],
    });

    const map = await resolveOwnedImageAssets(supabase, 'user-1', ['owned-img', 'other-img', 'missing']);
    expect([...map.keys()]).toEqual(['owned-img']);
    expect(map.get('owned-img')?.signedUrl).toBe('https://signed.example.com/owned.png');
  });
});
