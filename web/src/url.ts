/** The address of the Screener, or of All subnets. It keeps the rest of the query, such as the up axis. */
export function viewUrl(view?: 'all') {
  const query = new URLSearchParams(location.search)
  if (view) query.set('view', view)
  else query.delete('view')
  return query.size ? `/?${query}` : '/'
}
