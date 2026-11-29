import { expect, it } from 'vitest';
import { pageMetadata } from '../src/lib/pageMetadata';

it('recognizes the rewards admin page while keeping unknown admin routes unavailable', () => {
  expect(pageMetadata('/admin/rewards')).toMatchObject({ status: 200, noindex: true });
  expect(pageMetadata('/admin/not-a-real-tab')).toMatchObject({ status: 404 });
});
