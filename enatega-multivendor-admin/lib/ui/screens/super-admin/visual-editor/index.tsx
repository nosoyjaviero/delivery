'use client';

import { getAccessToken } from '@/lib/utils/methods/auth';
import { setUserLocale } from '@/lib/utils/methods/locale';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import styles from './visual-editor.module.css';

type Kind = 'banners' | 'types' | 'categories' | 'businesses';
type Section = Exclude<Kind, 'businesses'>;
type Asset = { id: number; image: string; isActive: boolean };
type ShopType = Asset & { name: string; slug: string };
type Category = Asset & { name: string; description: string; baseType: string };
type Banner = Asset & {
  title: string; description: string; action: string; screen: string;
  shopType: string; slug: string;
};
type Business = {
  id: number; name: string; slug: string; baseType: string;
  typeIds: number[]; categoryIds: number[];
};
type Data = { banners: Banner[]; types: ShopType[]; categories: Category[]; businesses: Business[] };
type Draft = {
  kind: Kind; id: number | null; name: string; description: string; image: string;
  isActive: boolean; baseType: string; action: string; screen: string;
  shopType: string; slug: string; typeIds: number[]; categoryIds: number[];
};

const blank = (kind: Kind): Draft => ({
  kind, id: null, name: '', description: '', image: '', isActive: true,
  baseType: 'restaurant', action: 'Navigate Specific Page', screen: 'Grocery List',
  shopType: '', slug: '', typeIds: [], categoryIds: [],
});

function toDraft(kind: Kind, item: ShopType | Category | Banner | Business): Draft {
  const common = { ...blank(kind), id: item.id };
  if (kind === 'businesses') {
    const business = item as Business;
    return { ...common, name: business.name, baseType: business.baseType,
      typeIds: business.typeIds, categoryIds: business.categoryIds };
  }
  if (kind === 'banners') {
    const banner = item as Banner;
    return { ...common, name: banner.title, description: banner.description,
      image: banner.image, isActive: banner.isActive, action: banner.action,
      screen: banner.screen, shopType: banner.shopType, slug: banner.slug };
  }
  if (kind === 'categories') {
    const category = item as Category;
    return { ...common, name: category.name, description: category.description,
      image: category.image, isActive: category.isActive, baseType: category.baseType };
  }
  const type = item as ShopType;
  return { ...common, name: type.name, image: type.image, isActive: type.isActive };
}

const baseUrl = (process.env.NEXT_PUBLIC_SERVER_URL ?? '')
  .replace(/\/graphql\/?$/, '').replace(/\/+$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!baseUrl) throw new Error('NEXT_PUBLIC_SERVER_URL');
  const response = await fetch(`${baseUrl}/api/visual-editor${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${getAccessToken()}`, ...init?.headers },
    cache: 'no-store',
  });
  const body: T & { error?: string } = await response.json();
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}

export default function VisualEditor() {
  const t = useTranslations('VisualEditor');
  const locale = useLocale();
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [kind, setKind] = useState<Kind>('banners');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [original, setOriginal] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const dirty = draft !== null && JSON.stringify(draft) !== original;

  const load = useCallback(async () => {
    const result = await request<Data>('');
    setData(result);
    return result;
  }, []);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message === 'NEXT_PUBLIC_SERVER_URL' ? t('configure') : err.message));
  }, [load, t]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const select = (next: Draft | null, nextKind = kind) => {
    if (busy) return;
    if (dirty && !window.confirm(t('unsaved'))) return;
    setDraft(next);
    setOriginal(next ? JSON.stringify(next) : '');
    setKind(nextKind);
    setError('');
    setMessage('');
  };

  const update = (changes: Partial<Draft>) => setDraft((current) =>
    current ? { ...current, ...changes } : current);

  const upload = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(t('invalidImage'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('image', file);
      const result = await request<{ url: string }>('/upload', { method: 'POST', body });
      update({ image: result.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    if (draft.kind === 'banners' && draft.action === 'Navigate Specific Restaurant' && !draft.screen) {
      setError(t('noBusiness'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    let saved = false;
    try {
      const payload = {
        ...draft, title: draft.name,
      };
      const path = draft.id === null ? '' : `/${draft.kind}/${draft.id}`;
      const result = await request<{ id: number }>(path, {
        method: draft.id === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      saved = true;
      setDraft({ ...draft, id: result.id });
      const refreshed = await load();
      const item = refreshed[draft.kind].find((entry) => entry.id === result.id);
      if (!item) throw new Error(t('error'));
      const next = toDraft(draft.kind, item);
      setDraft(next);
      setOriginal(JSON.stringify(next));
      setMessage(t('saved'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : t('error');
      setError(saved ? `${t('savedRefreshFailed')} ${detail}` : detail);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (field: 'typeIds' | 'categoryIds', id: number, checked: boolean) => {
    if (!draft) return;
    update({ [field]: checked ? [...draft[field], id] : draft[field].filter((value) => value !== id) });
  };

  const changeLanguage = async (value: string) => {
    if (value !== 'en' && value !== 'es') return;
    if (dirty && !window.confirm(t('unsaved'))) return;
    setBusy(true);
    try {
      await setUserLocale(value);
      setDraft(null);
      setOriginal('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally {
      setBusy(false);
    }
  };

  const items = data?.[kind] ?? [];
  const sectionName = kind === 'banners' ? t('newBanner') : kind === 'types' ? t('newType') : t('newCategory');

  return (
    <main className={styles.studio}>
      <header className={styles.topbar}>
        <div className={styles.brand}><span className={styles.mark}>✳</span> <b>STUDIO</b><span> / MULTI</span></div>
        <div className={styles.topActions}>
          <a href="/visual-editor/appearance" onClick={(event) => {
            if (dirty && !window.confirm(t('unsaved'))) event.preventDefault();
          }}>{t('appearance')} ↗</a>
          <select aria-label={t('language')} value={locale} disabled={busy}
            onChange={(event) => { void changeLanguage(event.target.value); }}>
            {!['en', 'es'].includes(locale) && <option value={locale}>{locale.toUpperCase()}</option>}
            <option value="es">Español</option><option value="en">English</option>
          </select>
          <a href="/management/shop-types" onClick={(event) => {
            if (dirty && !window.confirm(t('unsaved'))) event.preventDefault();
          }}>{t('oldPanel')} ↗</a>
        </div>
      </header>
      <div className={styles.content}>
        <div className={styles.heading}>
          <div><p className={styles.eyebrow}>{t('eyebrow')}</p><h1>{t('title')}</h1><p>{t('subtitle')}</p></div>
          <span className={styles.headingArt} aria-hidden="true">✦</span>
        </div>
        <nav className={styles.tabs} aria-label={t('eyebrow')}>
          {(['banners', 'types', 'categories', 'businesses'] as Kind[]).map((tab) => (
            <button type="button" key={tab} disabled={busy} className={tab === kind ? styles.activeTab : ''}
              onClick={() => select(null, tab)}>{t(tab)}</button>
          ))}
        </nav>
        {error && <div role="alert" className={styles.error}>{error}</div>}
        {message && <div role="status" className={styles.success}>{message}</div>}
        {!data ? <p>{error ? '' : t('loading')}</p> : (
          <div className={styles.workspace}>
            <section className={styles.library}>
              <div className={styles.sectionHeader}>
                <div><p className={styles.eyebrow}>01 / {t(kind)}</p><h2>{t(kind)}</h2></div>
                {kind !== 'businesses' && <button className={styles.addButton} type="button"
                  disabled={busy} onClick={() => select(blank(kind as Section))}>＋ {t('new')}</button>}
              </div>
              <div className={styles.itemList}>
                {items.map((item) => {
                  const name = 'title' in item ? item.title : item.name;
                  const image = 'image' in item ? item.image : '';
                  return (
                    <button type="button" key={item.id} className={`${styles.item} ${draft?.id === item.id ? styles.selected : ''}`}
                      onClick={() => select(toDraft(kind, item))} disabled={busy}>
                      <span className={styles.itemImage}>{image ? <img src={image} alt="" /> : '✳'}</span>
                      <span className={styles.itemText}><strong>{name}</strong>
                        {'isActive' in item && !item.isActive && <small>{t('hidden')}</small>}</span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  );
                })}
                {!items.length && <p className={styles.empty}>{t('empty')}</p>}
              </div>
            </section>
            <section className={styles.editor}>
              {!draft ? <div className={styles.emptyEditor}><span>✦</span><p>{t('choose')}</p></div> : (
                <form onSubmit={save}>
                  <div className={styles.sectionHeader}>
                    <div><p className={styles.eyebrow}>02 / {t('edit')}</p>
                      <h2>{draft.id === null ? sectionName : draft.name}</h2></div>
                  </div>
                  {draft.kind === 'businesses' ? (
                    <>
                      <p className={styles.hint}>{t('assignHint')}</p>
                      <fieldset className={styles.checks}><legend>{t('typeAssignments')}</legend>
                        {data.types.map((type) => {
                          const inherent = type.slug === draft.baseType;
                          return <label key={type.id}><input type="checkbox" checked={inherent || draft.typeIds.includes(type.id)}
                            disabled={inherent || busy} onChange={(event) => toggle('typeIds', type.id, event.target.checked)} />
                            {type.name} {!type.isActive && `(${t('hidden')})`}</label>;
                        })}
                        {!data.types.length && <p>{t('noOptions')}</p>}
                        <small>{t('baseHint')}</small>
                      </fieldset>
                      <fieldset className={styles.checks}><legend>{t('categoryAssignments')}</legend>
                        {data.categories.map((category) => <label key={category.id}><input type="checkbox"
                          checked={draft.categoryIds.includes(category.id)} disabled={busy}
                          onChange={(event) => toggle('categoryIds', category.id, event.target.checked)} />
                          {category.name} {!category.isActive && `(${t('hidden')})`}</label>)}
                        {!data.categories.length && <p>{t('noOptions')}</p>}
                      </fieldset>
                    </>
                  ) : (
                    <>
                      <label className={styles.field}>{draft.kind === 'banners' ? t('titleField') : t('name')}
                        <input required maxLength={draft.kind === 'types' ? 80 : draft.kind === 'categories' ? 120 : 160}
                          value={draft.name} onChange={(event) => update({ name: event.target.value })} /></label>
                      {draft.kind !== 'types' && <label className={styles.field}>{t('description')}
                        <textarea maxLength={2000} value={draft.description}
                          onChange={(event) => update({ description: event.target.value })} /></label>}
                      {draft.kind === 'categories' && <label className={styles.field}>{t('baseType')}
                        <select value={draft.baseType} onChange={(event) => update({ baseType: event.target.value })}>
                          <option value="restaurant">{t('restaurant')}</option><option value="grocery">{t('grocery')}</option>
                        </select></label>}
                      {draft.kind === 'banners' && <label className={styles.field}>{t('destination')}
                        <select value={draft.action === 'Navigate Specific Restaurant' ? 'business' : draft.screen}
                          onChange={(event) => {
                            const value = event.target.value;
                            update(value === 'business'
                              ? { action: 'Navigate Specific Restaurant', screen: '', slug: '', shopType: '' }
                              : { action: 'Navigate Specific Page', screen: value, slug: '', shopType: '' });
                          }}>
                          <option value="Grocery List">{t('storePage')}</option>
                          <option value="Near By Restaurants">{t('nearbyPage')}</option>
                          <option value="Top Brands">{t('brandsPage')}</option>
                          <option value="business">{t('businessPage')}</option>
                          {draft.action !== 'Navigate Specific Restaurant' &&
                            !['Grocery List', 'Near By Restaurants', 'Top Brands'].includes(draft.screen) &&
                            <option value={draft.screen}>{draft.screen || t('storePage')}</option>}
                        </select></label>}
                      {draft.kind === 'banners' && draft.action === 'Navigate Specific Restaurant' &&
                        <label className={styles.field}>{t('selectBusiness')}
                          <select required value={draft.screen} onChange={(event) => {
                            const business = data.businesses.find((entry) => String(entry.id) === event.target.value);
                            update({ screen: event.target.value, slug: business?.slug ?? '', shopType: business?.baseType ?? '' });
                          }}>
                            <option value="">{t('selectBusiness')}</option>
                            {data.businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
                          </select></label>}
                      <div className={styles.field}>{t('image')}
                        <label className={styles.upload}>↑ {t('upload')}
                          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
                            onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} />
                        </label><small>{t('imageHint')}</small></div>
                      <label className={styles.switch}><input type="checkbox" checked={draft.isActive}
                        onChange={(event) => update({ isActive: event.target.checked })} />{t('active')}</label>
                    </>
                  )}
                  <div className={styles.actions}>
                    <button type="button" disabled={busy} className={styles.cancel} onClick={() => select(null)}>{t('cancel')}</button>
                    <button type="submit" disabled={busy || !dirty} className={styles.save}>{busy ? t('saving') : t('save')} ↗</button>
                  </div>
                </form>
              )}
            </section>
            <aside className={styles.preview}>
              <p className={styles.eyebrow}>03 / {t('preview')}</p>
              <div className={styles.browser}><div className={styles.browserTop}><i /><i /><i /><span>your storefront</span></div>
                <div className={styles.previewBody}>
                  <div className={styles.previewNav}><b>✳</b><span>••••••</span><span>☰</span></div>
                  {draft?.kind === 'banners' ? (
                    <div className={styles.hero} style={draft.image ? { backgroundImage: `linear-gradient(90deg,rgba(30,27,24,.75),rgba(30,27,24,.1)),url("${draft.image}")` } : undefined}>
                      <small>FEATURED</small><strong>{draft.name || t('previewBanner')}</strong><p>{draft.description}</p><span>↗</span>
                    </div>
                  ) : <div className={styles.previewIntro}><small>DISCOVER</small><strong>{t('title')}</strong></div>}
                  <div className={styles.previewTitle}>{draft?.kind === 'categories' ? t('categories') : t('types')} <span>→</span></div>
                  <div className={styles.previewCards}>
                    {draft && ['types', 'categories'].includes(draft.kind) ? <div className={styles.previewCard}>
                      {draft.image ? <img src={draft.image} alt="" /> : <span>✳</span>}<b>{draft.name || t('imagePlaceholder')}</b>
                    </div> : <><div className={styles.previewCard}><span>✳</span></div><div className={styles.previewCard}><span>✦</span></div></>}
                  </div>
                </div>
              </div>
              <p className={styles.hint}>{t('previewHint')}</p>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
