import { faqGuides, findFaqGuide } from './faqContent';
import { BUSINESS_DETAILS } from './trustContent';
import type { PageMetadata } from './pageMetadata';
import { findServiceLocation, locationPath, serviceLocations } from './locationContent';

export function pageStructuredData(meta: PageMetadata, origin: string) {
  if (meta.noindex || meta.status !== 200) return null;
  const site = new URL('/', origin).href;
  const url = new URL(meta.path, origin).href;
  const guide = findFaqGuide(meta.path);
  const location = findServiceLocation(meta.path);
  const organization = { '@type': 'Organization', '@id': site + '#organization', name: 'DTH Tamizhan', legalName: BUSINESS_DETAILS.legalName, url: site, telephone: BUSINESS_DETAILS.phone, email: BUSINESS_DETAILS.email, logo: new URL('/dth-tamizhan-logo.png?v=share-20261230', origin).href };
  const website = { '@type': 'WebSite', '@id': site + '#website', name: 'DTH Tamizhan', url: site, publisher: { '@id': organization['@id'] } };
  const page = { '@type': guide ? 'FAQPage' : ['/faq', '/locations'].includes(meta.path) ? 'CollectionPage' : 'WebPage', '@id': url + '#webpage', url, name: meta.title, description: meta.description, isPartOf: { '@id': website['@id'] },
    ...(guide ? { inLanguage: 'en', mainEntity: guide.questions.map(item => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) } : {}),
    ...(meta.path === '/faq' ? { hasPart: faqGuides.map(item => ({ '@type': 'WebPage', url: new URL('/faq/' + item.slug, origin).href, name: item.title })) } : {}),
    ...(meta.path === '/locations' ? { hasPart: serviceLocations.map(item => ({ '@type': 'WebPage', url: new URL(locationPath(item), origin).href, name: `DTH installation in ${item.name}` })) } : {}),
    ...(location ? { mainEntity: { '@type': 'Service', name: `DTH connection and installation enquiries in ${location.name}`, serviceType: 'DTH connection and installation enquiries', provider: { '@id': organization['@id'] }, areaServed: { '@type': 'City', name: location.name, containedInPlace: { '@type': 'AdministrativeArea', name: `${location.district}, Tamil Nadu` } } } } : {}),
  };
  const breadcrumbs = { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: site },
    ...(meta.path !== '/' ? [{ '@type': 'ListItem', position: 2, name: location ? 'Tamil Nadu cities' : guide ? 'DTH FAQs' : meta.title.split(' | ')[0], item: location ? new URL('/locations', origin).href : guide ? new URL('/faq', origin).href : url }] : []),
    ...(guide ? [{ '@type': 'ListItem', position: 3, name: guide.title, item: url }] : []),
    ...(location ? [{ '@type': 'ListItem', position: 3, name: location.name, item: url }] : []),
  ] };
  return { '@context': 'https://schema.org', '@graph': [organization, website, page, breadcrumbs] };
}
