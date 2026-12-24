import { SUPPORT_PHONE } from './supportPhone';

const callNumber = SUPPORT_PHONE.replace(/[^+\d]/g, '');
const whatsappNumber = SUPPORT_PHONE.replace(/\D/g, '');

export function offlinePage(pathname: string): Response {
  const technician = /^\/technician(?:\/|$)/i.test(pathname);
  const heading = technician ? 'Technician portal is offline' : 'You’re offline';
  const instructions = technician
    ? 'Reconnect to view service jobs or manage your technician profile.'
    : 'Reconnect to continue on this page. You can also contact us for help with your DTH service.';

  return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#64182f">
  <title>${heading} | DTH Tamizhan</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fffaf2; color: #281c20; font: 16px system-ui, sans-serif; }
    main { max-width: 360px; padding: 28px; text-align: center; }
    h1 { font-size: 24px; }
    p { line-height: 1.6; color: #6c5b60; }
    .contacts { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin-top: 16px; }
    a, button { border: 1px solid #64182f; border-radius: 12px; padding: 12px 20px; font: inherit; }
    button { background: #64182f; color: #fff; cursor: pointer; }
    a { color: #64182f; text-decoration: none; }
  </style>
</head>
<body>
  <main>
    <strong>DTH Tamizhan</strong>
    <h1>${heading}</h1>
    <p>${instructions}</p>
    <button type="button" id="retry">Try again</button>
    <div class="contacts">
      <a href="tel:${callNumber}">Call support</a>
      <a href="https://wa.me/${whatsappNumber}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
    </div>
    <p>WhatsApp requires an internet connection.</p>
  </main>
  <script>document.getElementById('retry').addEventListener('click', () => location.reload());</script>
</body>
</html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
