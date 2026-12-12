export function isWidgetRoute(pathname = window.location.pathname): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/'
  return clean === '/widget' || clean.endsWith('/widget.html')
}
