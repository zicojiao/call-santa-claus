export function manualQa(url: URL): boolean {
  return url.searchParams.get('utm_source') === 'launch_qa';
}
