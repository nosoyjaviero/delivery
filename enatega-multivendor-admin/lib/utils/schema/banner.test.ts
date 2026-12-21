import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BannerSchema } from './banner';

const banner = { title: 'Banner', description: 'Description', file: 'https://example.com/image.png' };

test('allows an existing banner without a destination to be edited', async () => {
  assert.equal(await BannerSchema.isValid({ ...banner, action: null, screen: null }), true);
  assert.equal(await BannerSchema.isValid({ ...banner, action: { label: 'None', code: '' }, screen: null }), true);
});

test('requires a destination after choosing an action', async () => {
  const action = { label: 'Page', code: 'Navigate Specific Page' };
  assert.equal(await BannerSchema.isValid({ ...banner, action, screen: null }), false);
  assert.equal(await BannerSchema.isValid({ ...banner, action, screen: { label: 'Grocery List', code: 'Grocery List' } }), true);
});
