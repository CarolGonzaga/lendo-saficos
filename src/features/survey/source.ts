const aliases: Record<string, string> = {
  ig: 'instagram', twitter: 'x', 'twitter.com': 'x', 'x.com': 'x',
  wa: 'whatsapp', 'wa.me': 'whatsapp', fb: 'facebook',
};

const labels: Record<string, string> = {
  instagram: 'Instagram', x: 'X (Twitter)', whatsapp: 'WhatsApp', tiktok: 'TikTok',
  facebook: 'Facebook', threads: 'Threads', blog: 'Blog', email: 'E-mail',
};

export function surveySource(search: string) {
  const params = new URLSearchParams(search);
  for (const key of ['utm_source', 'origem', 'source']) {
    const value = params.get(key)?.trim().toLowerCase();
    if (value && /^[a-z0-9][a-z0-9_.-]{0,49}$/.test(value)) {
      return Object.hasOwn(aliases, value) ? aliases[value] : value;
    }
  }
  return '';
}

export function sourceLabel(source: string) {
  if (!source) return 'Sem origem informada';
  return Object.hasOwn(labels, source) ? labels[source] : source;
}
