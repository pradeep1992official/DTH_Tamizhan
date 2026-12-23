import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShortFaq } from '../ShortFaq';
import { newConnectionFaqs } from '../../lib/pageFaqs';
import { packInformationPath } from '../../lib/packInformation';
import { packBoxType, packPackageType, type CatalogData } from '../../lib/newConnectionCatalog';
import { bookingUrl, compareUrl, defaultBrowseFilters, filterSortPacks, pricingForFilter, type BrowseFilters, type PackSelection, type VisiblePack } from '../../lib/newConnectionBrowse';
import { translations } from '../../lib/translations';
import type { Language } from '../../types';
import { packDisplayName, packageCardLabel, validityLabel } from '../../lib/newConnectionDisplay';
import { Check, ChevronDown, HelpCircle, House, Tv } from '../../lib/icons';
import { PackChips } from './PackChips';
import { PackageImage } from './PackageImage';
import { CatalogLogo, currency, SampleNote } from './Shared';

interface Props { initialBrandId?: string; data: CatalogData; items: VisiblePack[]; lang: Language; selected: PackSelection[]; limit: boolean; onToggle: (item: VisiblePack, validity: number) => void; onRemove: (id: string) => void; onValidity: (id: string, validity: number) => void; onClear: () => void }
type DishChoice = '' | 'only_box' | 'full_set' | 'unsure';
export function CatalogPage({ initialBrandId, data, items, lang, selected, limit, onToggle, onRemove, onValidity, onClear }: Props) {
  const catalogRef = useRef<HTMLDivElement>(null);
  const compareBarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = compareBarRef.current;
    if (!bar) return;
    const measure = () => catalogRef.current?.style.setProperty('--compare-bar-height', `${bar.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure); observer.observe(bar);
    return () => observer.disconnect();
  }, [selected.length]);
  const filtersId = useId();
  const t = translations[lang]; const brands = useMemo(() => [...data.brands].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)), [data.brands]);
  const installationNotes = [...new Set(brands.map(brand => brand.serviceNote.trim()).filter(Boolean))];
  const [savedBrowse] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('dth:pack-browse') || '{}') ?? {}; } catch { return {}; }
  });
  const savedDishChoice: DishChoice = ['only_box', 'full_set', 'unsure'].includes(savedBrowse.dishChoice) ? savedBrowse.dishChoice : '';
  const savedPackageType: BrowseFilters['packageType'] = savedBrowse.filters?.packageType === 'only_box' || savedBrowse.filters?.packageType === 'full_set' ? savedBrowse.filters.packageType : '';
  const linkedBrand = initialBrandId && brands.some(brand => brand.id === initialBrandId) ? initialBrandId : '';
  const [brandId, setBrandId] = useState<string>(linkedBrand || (typeof savedBrowse.brandId === 'string' ? savedBrowse.brandId : ''));
  const [dishChoice, setDishChoice] = useState<DishChoice>(() => savedDishChoice || savedPackageType);
  const [filters, setFilters] = useState<BrowseFilters>(() => ({
    ...defaultBrowseFilters,
    ...(!linkedBrand ? {
    ...Object.fromEntries((['type', 'validity'] as const).filter(key => typeof savedBrowse.filters?.[key] === 'string').map(key => [key, savedBrowse.filters[key]])),
    sort: ['price', 'channels', 'perChannel'].includes(savedBrowse.filters?.sort) ? savedBrowse.filters.sort : 'price',
    } : {}),
    packageType: savedDishChoice === 'unsure' ? '' : savedDishChoice === 'only_box' || savedDishChoice === 'full_set' ? savedDishChoice : !linkedBrand ? savedPackageType : '',
  }));
  const [validities, setValidities] = useState<Record<string, number>>({});
  useEffect(() => {
    try { sessionStorage.setItem('dth:pack-browse', JSON.stringify({ brandId, filters, dishChoice })); } catch { /* Storage can be unavailable. */ }
  }, [brandId, filters, dishChoice]);
  const listed = useMemo(() => filterSortPacks(items, filters, brandId || undefined, { ...Object.fromEntries(selected.map(s => [s.id, s.validity])), ...validities }), [items, filters, brandId, selected, validities]);
  function chooseBrand(id: string) { setBrandId(id); }
  function chooseDishChoice(choice: Exclude<DishChoice, ''>) {
    if (selected.length) onClear();
    setDishChoice(choice);
    setFilters(current => ({ ...current, packageType: choice === 'unsure' ? '' : choice }));
  }
  function changeDishChoice() {
    if (selected.length) onClear();
    setDishChoice('');
    setFilters(current => ({ ...current, packageType: '' }));
  }
  function clearFilters() { setBrandId(''); setFilters(current => ({ ...defaultBrowseFilters, sort: current.sort, packageType: dishChoice === 'unsure' ? '' : dishChoice || '' })); }
  const update = (key: keyof BrowseFilters, value: string) => setFilters(f => ({ ...f, [key]: value }));
  const validityOptions = [...new Map(items.flatMap(item => item.pack.pricingOptions).map(option => [option.validityMonths ? `months:${option.validityMonths}` : String(option.validityDays), option])).entries()].sort((a, b) => a[1].validityDays - b[1].validityDays);
  const startingPrices = useMemo(() => {
    const minimumPrice = (packageType: 'only_box' | 'full_set') => {
      let minimum = Infinity;
      for (const item of items) {
        if (packPackageType(item.pack) !== packageType) continue;
        for (const option of item.pack.pricingOptions) if (option.price > 0) minimum = Math.min(minimum, option.price);
      }
      return Number.isFinite(minimum) ? minimum : null;
    };
    return { only_box: minimumPrice('only_box'), full_set: minimumPrice('full_set') };
  }, [items]);
  const fromPrice = (price: number | null) => price === null
    ? (lang === 'en' ? 'Starting price unavailable' : 'தொடக்க விலை கிடைக்கவில்லை')
    : `${lang === 'en' ? 'From' : 'முதல்'} ${currency(price, lang)}`;
  const comparisonHintId = `${filtersId}-comparison-hint`;
  const comparisonFull = selected.length >= 3;
  const dishChoiceLabel = dishChoice === 'only_box'
    ? (lang === 'en' ? 'Yes, I have a dish' : 'ஆம், என்னிடம் டிஷ் உள்ளது')
    : dishChoice === 'full_set'
      ? (lang === 'en' ? 'No, I need everything' : 'இல்லை, அனைத்தும் தேவை')
      : (lang === 'en' ? "I'm not sure" : 'எனக்குத் தெரியவில்லை');
  if (!brands.length || !items.length) return <section className="connection-state"><h1>{t.ncSoon}</h1><p>{t.ncSoonText}</p><ShortFaq entries={newConnectionFaqs(lang)} title={lang === 'ta' ? 'அடிக்கடி கேட்கப்படும் கேள்விகள்' : 'Frequently asked questions'} /></section>;
  return <div className="connection-catalog" ref={catalogRef} data-has-comparison={selected.length > 0}>
    <header className="connection-heading connection-catalog-heading"><h1>{t.ncNav}</h1><p>{lang === 'en' ? 'Start with what you have at home.' : 'உங்கள் வீட்டில் உள்ளவற்றிலிருந்து தொடங்குங்கள்.'}</p></header>
    <section className="connection-dish-question" aria-labelledby={`${filtersId}-dish-question`}>
      <div className="connection-dish-heading">
        <div><h2 id={`${filtersId}-dish-question`}>{lang === 'en' ? 'Do you already have a dish at home?' : 'உங்கள் வீட்டில் ஏற்கனவே டிஷ் உள்ளதா?'}</h2><p>{lang === 'en' ? "We'll show packs that fit your setup." : 'உங்கள் அமைப்புக்கு ஏற்ற பேக்குகளைக் காட்டுகிறோம்.'}</p></div>
        <img className="connection-dish-illustration" src="/dish-antenna.png" alt="" width="500" height="500" />
      </div>
      {!dishChoice ? <>
        <div className="connection-dish-options">
          <button type="button" className="connection-dish-option connection-dish-option-existing" onClick={() => chooseDishChoice('only_box')}>
            <span className="connection-dish-option-top"><span className="connection-dish-option-icon" aria-hidden="true"><Tv size={20} /></span><span className="connection-dish-option-kicker">{lang === 'en' ? 'EXISTING DISH' : 'ஏற்கனவே உள்ள டிஷ்'}</span></span>
            <strong>{lang === 'en' ? 'Yes, I have a dish' : 'ஆம், என்னிடம் டிஷ் உள்ளது'}</strong>
            <span className="connection-dish-option-subtitle">{lang === 'en' ? 'Set-top box only' : 'செட்-டாப் பாக்ஸ் மட்டும்'}</span>
            <b>{fromPrice(startingPrices.only_box)}</b>
            <small>{lang === 'en' ? 'Keep your dish; add a new set-top box.' : 'உங்கள் டிஷை வைத்துக்கொண்டு புதிய செட்-டாப் பாக்ஸைச் சேர்க்கவும்.'}</small>
          </button>
          <button type="button" className="connection-dish-option connection-dish-option-complete" onClick={() => chooseDishChoice('full_set')}>
            <span className="connection-dish-option-top"><span className="connection-dish-option-icon" aria-hidden="true"><House size={20} /></span><span className="connection-dish-option-kicker">{lang === 'en' ? 'COMPLETE SETUP' : 'முழு அமைப்பு'}</span></span>
            <strong>{lang === 'en' ? 'No, I need everything' : 'இல்லை, அனைத்தும் தேவை'}</strong>
            <span className="connection-dish-option-subtitle">{lang === 'en' ? 'Complete connection' : 'முழு இணைப்பு'}</span>
            <b>{fromPrice(startingPrices.full_set)}</b>
            <small>{lang === 'en' ? 'Dish, set-top box and installation included.' : 'டிஷ், செட்-டாப் பாக்ஸ் மற்றும் நிறுவல் சேர்க்கப்பட்டுள்ளது.'}</small>
          </button>
          <button type="button" className="connection-dish-option connection-dish-option-unsure" onClick={() => chooseDishChoice('unsure')}>
            <span className="connection-dish-option-icon" aria-hidden="true"><HelpCircle size={20} /></span>
            <span className="connection-dish-option-unsure-copy"><strong>{lang === 'en' ? "I'm not sure" : 'எனக்குத் தெரியவில்லை'}</strong><span>{lang === 'en' ? 'See both options before deciding.' : 'முடிவு செய்வதற்கு முன் இரண்டு விருப்பங்களையும் பார்க்கவும்.'}</span></span>
            <span className="connection-dish-option-unsure-action">{lang === 'en' ? 'Show both' : 'இரண்டையும் காட்டு'}</span>
          </button>
        </div>
      </> : <div className="connection-dish-answer">
        <div><strong>{dishChoiceLabel}</strong></div>
        <button type="button" onClick={changeDishChoice}>{lang === 'en' ? 'Change answer' : 'பதிலை மாற்றவும்'}</button>
      </div>}
      {dishChoice === 'unsure' && <p className="connection-dish-guidance">{lang === 'en' ? 'Showing both connection types.' : 'இரண்டு இணைப்பு வகைகளும் காட்டப்படுகின்றன.'}</p>}
    </section>
    {dishChoice && <>
    <div className="connection-list-heading"><h2>{t.ncPacks} <span>{listed.length}</span></h2><div className="connection-catalog-actions">
      <label>{t.ncBrand}<select aria-label={t.ncBrand} value={brandId} onChange={e => chooseBrand(e.target.value)}><option value="">{lang === 'en' ? 'All brands' : t.ncAll}</option>{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>{t.ncQuality}<select aria-label={t.ncQuality} value={filters.type} onChange={e => update('type', e.target.value)}><option value="">{t.ncAll}</option><option value="HD">HD</option><option value="SD">SD</option></select></label>
      <label>{t.ncValidity}<select aria-label={t.ncValidity} value={filters.validity} onChange={e => update('validity', e.target.value)}><option value="">{t.ncAll}</option>{validityOptions.map(([key, option]) => <option key={key} value={key}>{validityLabel(option.validityDays, lang, option.validityMonths)}</option>)}</select></label>
    </div></div>

    {!listed.length && <div className="connection-state"><p>{t.ncEmpty}</p><button onClick={clearFilters}>{t.ncReset}</button></div>}
    <div className="connection-pack-grid">{listed.map(item => {
      const { pack, counts } = item;
      const chosen = pricingForFilter(pack, filters.validity, validities[pack.id] || selected.find(s => s.id === pack.id)?.validity);
      const packageType = packPackageType(pack);
      const isCompared = selected.some(s => s.id === pack.id);
      return <article key={pack.id} className="connection-pack" data-selected={isCompared}>
        {isCompared && <span className="connection-comparison-state"><Check size={13} aria-hidden="true" />{lang === 'en' ? 'Selected for comparison' : '\u0b92\u0baa\u0bcd\u0baa\u0bbf\u0b9f \u0ba4\u0bc7\u0bb0\u0bcd\u0ba8\u0bcd\u0ba4\u0bc6\u0b9f\u0bc1\u0b95\u0bcd\u0b95\u0baa\u0bcd\u0baa\u0b9f\u0bcd\u0b9f\u0ba4\u0bc1'}</span>}

        <div className="connection-pack-product"><div className="connection-card-brand"><CatalogLogo key={item.brand.logoUrl} url={item.brand.logoUrl || (item.brand.name.toLowerCase().includes('airtel') ? '/airtel_logo.png' : item.brand.name.toLowerCase().replace(/[^a-z]/g, '').includes('tataplay') ? '/tata_logo.png' : '')} name={item.brand.name} size={24} /><span>{item.brand.name}</span></div><PackageImage brand={item.brand.name} pack={pack.name} packageType={packageType} boxType={packBoxType(pack)} /></div>
        <PackChips showValidity={false} pack={pack} hdCount={counts.hdChannelCount} option={chosen} lang={lang} onValidity={validity => { setValidities(v => ({ ...v, [pack.id]: validity })); onValidity(pack.id, validity); }} />
        <div className="connection-price"><div className="connection-price-amount"><div className="connection-price-line"><strong>{currency(chosen.price, lang)}</strong></div></div><div className="connection-card-validity"><span>{t.ncValidity} :</span>{pack.pricingOptions.length === 1 ? <strong>{validityLabel(chosen.validityDays, lang, chosen.validityMonths)}</strong> : <select aria-label={`${t.ncValidity}: ${packDisplayName(pack.name)}`} value={chosen.validityDays} onChange={e => { const validity = Number(e.target.value); setValidities(v => ({ ...v, [pack.id]: validity })); onValidity(pack.id, validity); }}>{pack.pricingOptions.map(option => <option key={option.validityDays} value={option.validityDays}>{validityLabel(option.validityDays, lang, option.validityMonths)}</option>)}</select>}</div></div>
        <div className="connection-pack-muted"><h3>{packDisplayName(pack.name)}</h3><p>{counts.channelCount} {t.ncChannels} &middot; {counts.hdChannelCount} HD</p>
          {packageType && <p className="connection-package-includes"><Check size={14} aria-hidden="true" /><span>{packageType === 'only_box' ? (lang === 'en' ? 'Free installation' : '\u0b87\u0bb2\u0bb5\u0b9a \u0ba8\u0bbf\u0bb1\u0bc1\u0bb5\u0bb2\u0bcd') : (lang === 'en' ? 'Dish + free installation' : '\u0b9f\u0bbf\u0bb7\u0bcd + \u0b87\u0bb2\u0bb5\u0b9a \u0ba8\u0bbf\u0bb1\u0bc1\u0bb5\u0bb2\u0bcd')}</span></p>}
          <SampleNote name={pack.name} lang={lang} />
          {!/\bSAMPLE\b/i.test(`${pack.name} ${item.brand.name}`) && <p><a href={packInformationPath(item)}>{lang === 'ta' ? 'பேக் விலை மற்றும் விவரங்கள்' : 'Pack prices and information'}</a></p>}
        </div>
        <div className="connection-card-actions"><Link to={`/new-connection/packs/${encodeURIComponent(pack.id)}?validity=${chosen.validityDays}`}><span className="link-label">{t.ncView}</span><span className="link-arrow" aria-hidden="true">&rarr;</span></Link><label className="connection-check connection-card-compare" htmlFor={`${filtersId}-compare-${pack.id}`} data-selected={isCompared}><input id={`${filtersId}-compare-${pack.id}`} type="checkbox" aria-label={`${t.ncCompare}: ${packDisplayName(pack.name)}`} checked={isCompared} disabled={comparisonFull && !isCompared} aria-describedby={comparisonFull ? comparisonHintId : undefined} onChange={() => onToggle(item, chosen.validityDays)} />{t.ncCompare}</label><Link className="connection-primary" to={bookingUrl(pack, chosen.validityDays)}>{t.ncSelect}</Link></div>
      </article>;
    })}</div>
    {installationNotes.length > 0 && <details className="connection-installation-info"><summary>{lang === 'en' ? 'Installation info' : '\u0ba8\u0bbf\u0bb1\u0bc1\u0bb5\u0bb2\u0bcd \u0ba4\u0b95\u0bb5\u0bb2\u0bcd'}<ChevronDown size={20} aria-hidden="true" /></summary>{installationNotes.map(note => <p key={note}>{note}</p>)}</details>}
    {data.settings.priceDisclaimer && <p className="connection-disclaimer">{data.settings.priceDisclaimer}</p>}
    <ShortFaq entries={newConnectionFaqs(lang)} title={lang === 'ta' ? 'அடிக்கடி கேட்கப்படும் கேள்விகள்' : 'Frequently asked questions'} />
    {selected.length > 0 && <aside ref={compareBarRef} className="connection-compare-bar" aria-label={t.ncCompare}><div className="connection-compare-summary">
      <strong>{lang === 'en' ? `${selected.length} of 3 packs selected` : `${selected.length} / 3 ${t.ncSelected}`}</strong>
      <div className="connection-selection">{selected.map(s => {
        const item = items.find(i => i.pack.id === s.id);
        const type = item && packPackageType(item.pack);
        const label = item ? [item.brand.name, packDisplayName(item.pack.name), type ? packageCardLabel(type, lang) : ''].filter(Boolean).join(' \u00b7 ') : t.ncUnavailable;
        return <button key={s.id} title={label} aria-label={`${t.ncRemove}: ${label}`} onClick={() => onRemove(s.id)}><span className="connection-selection-label">{label}</span><span className="connection-selection-remove" aria-hidden="true">&times;</span></button>;
      })}</div>
      <p id={comparisonHintId} role="status" className="connection-limit">{comparisonFull || limit ? (lang === 'en' ? 'Maximum 3 packs selected. Remove one to choose another.' : t.ncMaxThree) : selected.length < 2 ? (lang === 'en' ? 'Select at least 2 packs' : t.ncChooseTwo) : (lang === 'en' ? 'Compare up to 3 packs' : t.ncMaxThree)}</p>
    </div><div className="connection-compare-actions"><button onClick={onClear}>{t.ncClear}</button>{selected.length >= 2 ? <Link className="connection-primary" to={compareUrl(selected)}>{t.ncCompare}</Link> : <button disabled aria-describedby={comparisonHintId}>{t.ncCompare}</button>}</div></aside>}
    </>}

  </div>;
}
