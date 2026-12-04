import { catalogSlug, type CatalogData } from './newConnectionCatalog';
import { visibleCatalog, type VisiblePack } from './newConnectionBrowse';
import type { PageMetadata } from './pageMetadata';

export function packInformationPath(item: VisiblePack) {
  return `/packs/${item.brand.slug}/${catalogSlug(item.pack.name)}--${item.pack.id}`;
}

export function publishedPackInformation(data: CatalogData) {
  return visibleCatalog(data)
    .filter(item => !/\bSAMPLE\b/i.test(`${item.pack.name} ${item.brand.name}`) && item.pack.pricingOptions.length > 0)
    .sort((a, b) => a.brand.sortOrder - b.brand.sortOrder || a.pack.sortOrder - b.pack.sortOrder || a.pack.name.localeCompare(b.pack.name));
}

export function packInformationMetadata(item?: VisiblePack): PageMetadata {
  return {
    path: item ? packInformationPath(item) : '/packs', status: 200, noindex: false,
    title: item ? `${item.brand.name} ${item.pack.name}: Price, Validity & Channels | DTH Tamizhan` : 'DTH Pack Information: Prices, Validity & Channels | DTH Tamizhan',
    description: item ? `Review ${item.brand.name} ${item.pack.name}: prices, validity, ${item.counts.channelCount} listed ${item.counts.channelCount === 1 ? 'channel' : 'channels'} and new-connection booking details.` : 'Explore published DTH connection packs by operator. Check pack prices, subscription validity, channel lists and equipment details before booking.',
  };
}

export function packInformationSchema(items: VisiblePack[], origin: string, item?: VisiblePack) {
  const url = (path: string) => new URL(path, origin).href;
  const meta = packInformationMetadata(item);
  const breadcrumbs = { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: url('/') },
    { '@type': 'ListItem', position: 2, name: 'DTH packs', item: url('/packs') },
    ...(item ? [{ '@type': 'ListItem', position: 3, name: `${item.brand.name} ${item.pack.name}`, item: url(meta.path) }] : []),
  ] };
  return item ? [breadcrumbs, {
    '@type': 'Product', '@id': url(meta.path) + '#pack', name: `${item.brand.name} ${item.pack.name}`,
    description: meta.description, url: url(meta.path), brand: { '@type': 'Brand', name: item.brand.name },
    category: 'New DTH connection pack',
    additionalProperty: [{ '@type': 'PropertyValue', name: 'Listed channels', value: item.counts.channelCount }],
  }] : [breadcrumbs, { '@type': 'ItemList', itemListElement: items.map((entry, index) => ({ '@type': 'ListItem', position: index + 1, name: `${entry.brand.name} ${entry.pack.name}`, url: url(packInformationPath(entry)) })) }];
}
