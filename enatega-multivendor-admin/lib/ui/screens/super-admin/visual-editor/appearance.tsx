'use client';

import { getAccessToken } from '@/lib/utils/methods/auth';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import styles from './visual-editor.module.css';

type Link = { label: string; url: string };
type Section = { title: string; links: Link[] };
type Appearance = { name: string; logo: string; footerSections: Section[] | null };

function move<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const result = [...items];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

const baseUrl = (process.env.NEXT_PUBLIC_SERVER_URL ?? '')
  .replace(/\/graphql\/?$/, '').replace(/\/+$/, '');

async function request<T>(path: string, init?: Parameters<typeof fetch>[1]): Promise<T> {
  if (!baseUrl) throw new Error('NEXT_PUBLIC_SERVER_URL');
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${getAccessToken()}`, ...init?.headers },
    cache: 'no-store',
  });
  const body: T & { error?: string } = await response.json();
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}

export default function AppearanceEditor() {
  const t = useTranslations('VisualEditor');
  const [draft, setDraft] = useState<Appearance | null>(null);
  const [original, setOriginal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = draft !== null && JSON.stringify(draft) !== original;

  useEffect(() => {
    request<{ appearance: Appearance | null }>('/api/multivendor/appearance')
      .then(({ appearance }) => {
        const value = appearance ?? { name: 'Enatega', logo: '', footerSections: null };
        setDraft(value);
        setOriginal(JSON.stringify(value));
      }).catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const updateSections = (sections: Section[]) =>
    setDraft((current) => current && { ...current, footerSections: sections });
  const updateSection = (index: number, section: Section) =>
    updateSections((draft?.footerSections ?? []).map((item, i) => i === index ? section : item));

  const upload = async (file?: File) => {
    if (!file || !draft) return;
    if (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(t('invalidImage'));
      return;
    }
    setBusy(true); setError('');
    try {
      const body = new FormData();
      body.append('image', file);
      const result = await request<{ url: string }>('/api/visual-editor/upload', { method: 'POST', body });
      setDraft((current) => current && { ...current, logo: result.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally { setBusy(false); }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await request('/api/visual-editor/appearance', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
      });
      setOriginal(JSON.stringify(draft));
      setMessage(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally { setBusy(false); }
  };

  return (
    <main className={styles.studio}>
      <header className={styles.topbar}>
        <b>{t('appearance')}</b>
        <a href="/visual-editor" onClick={(event) => {
          if (dirty && !window.confirm(t('unsaved'))) event.preventDefault();
        }}>{t('backToEditor')}</a>
      </header>
      <div className={styles.content}>
        <div className={styles.heading}><div><h1>{t('appearance')}</h1><p>{t('appearanceHint')}</p></div></div>
        {error && <div role="alert" className={styles.error}>{error}</div>}
        {message && <div role="status" className={styles.success}>{message}</div>}
        {draft && <form onSubmit={save} className={styles.editor}>
          <label className={styles.field}>{t('brandName')}
            <input required maxLength={100} value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <div className={styles.field}>{t('brandLogo')}
            {draft.logo && <img src={draft.logo} alt={draft.name} style={{ maxWidth: 200, maxHeight: 100, objectFit: 'contain' }} />}
            <label className={styles.upload}>{t('upload')}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
                onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
            {draft.logo && <button type="button" onClick={() => setDraft({ ...draft, logo: '' })}>{t('removeLogo')}</button>}
          </div>
          <label className={styles.switch}>
            <input type="checkbox" checked={draft.footerSections !== null}
              onChange={(event) => setDraft({ ...draft, footerSections: event.target.checked ? [] : null })} />
            {t('customFooter')}
          </label>
          <p className={styles.hint}>{t('footerHint')}</p>
          {draft.footerSections?.map((section, index) => (
            <fieldset key={index} className={styles.checks}>
              <legend>{t('footerSection')} {index + 1}</legend>
              <label className={styles.field}>{t('sectionTitle')}
                <input required maxLength={100} value={section.title}
                  onChange={(event) => updateSection(index, { ...section, title: event.target.value })} /></label>
              {section.links.map((link, linkIndex) => (
                <div key={linkIndex}>
                  <label className={styles.field}>{t('linkLabel')}
                    <input required maxLength={100} value={link.label} onChange={(event) =>
                      updateSection(index, { ...section, links: section.links.map((entry, i) =>
                        i === linkIndex ? { ...entry, label: event.target.value } : entry) })} /></label>
                  <label className={styles.field}>{t('linkUrl')}
                    <input required maxLength={500} value={link.url} onChange={(event) =>
                      updateSection(index, { ...section, links: section.links.map((entry, i) =>
                        i === linkIndex ? { ...entry, url: event.target.value } : entry) })} /></label>
                  <button type="button" onClick={() => updateSection(index, {
                    ...section, links: section.links.filter((_, i) => i !== linkIndex),
                  })}>{t('removeLink')}</button>
                  <button type="button" disabled={linkIndex === 0} onClick={() =>
                    updateSection(index, { ...section, links: move(section.links, linkIndex, -1) })}>{t('moveUp')}</button>
                  <button type="button" disabled={linkIndex === section.links.length - 1} onClick={() =>
                    updateSection(index, { ...section, links: move(section.links, linkIndex, 1) })}>{t('moveDown')}</button>
                </div>
              ))}
              <button type="button" disabled={section.links.length >= 10} onClick={() =>
                updateSection(index, { ...section, links: [...section.links, { label: '', url: '' }] })}>{t('addLink')}</button>
              <button type="button" onClick={() => updateSections(draft.footerSections!.filter((_, i) => i !== index))}>
                {t('removeSection')}</button>
              <button type="button" disabled={index === 0} onClick={() =>
                updateSections(move(draft.footerSections!, index, -1))}>{t('moveUp')}</button>
              <button type="button" disabled={index === draft.footerSections!.length - 1} onClick={() =>
                updateSections(move(draft.footerSections!, index, 1))}>{t('moveDown')}</button>
            </fieldset>
          ))}
          {draft.footerSections && <button type="button" disabled={draft.footerSections.length >= 6} onClick={() =>
            updateSections([...draft.footerSections!, { title: '', links: [] }])}>{t('addSection')}</button>}
          <div className={styles.actions}><button type="submit" className={styles.save} disabled={busy || !dirty}>
            {busy ? t('saving') : t('save')}</button></div>
          <div className={styles.preview} style={{ marginTop: 24 }}>
            <p className={styles.eyebrow}>{t('preview')}</p>
            <div className={styles.browser}>
              <div className={styles.browserTop}><span>{draft.name}</span></div>
              <div className={styles.previewBody}>
                {draft.logo ? <img src={draft.logo} alt={draft.name} style={{ maxHeight: 48, maxWidth: 180 }} /> : <strong>{draft.name}</strong>}
              </div>
              {draft.footerSections !== null && <div style={{ background: '#141414', color: 'white', padding: 18 }}>
                {draft.footerSections.map((section, index) => <div key={index}>
                  <strong>{section.title}</strong>
                  {section.links.map((link, i) => <div key={i}>{link.label}</div>)}
                </div>)}
                <small>© {new Date().getFullYear()} {draft.name}</small>
              </div>}
            </div>
          </div>
        </form>}
      </div>
    </main>
  );
}
