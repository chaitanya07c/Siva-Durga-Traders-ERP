const PAGE_SIZE = 1000

type Page<T> = { data: T[] | null; error: { message: string } | null; count: number | null }

/**
 * Loads every row of a query. Supabase returns only a limited number of rows for
 * one request (1,000 by default) and gives no error when it leaves some out, so
 * totals made from one request become too low as the records grow.
 *
 * The query must select with { count: 'exact' } and end with a unique order such
 * as .order('id'), so that no row is missed or repeated between pages.
 * If any page fails, data is null: never a partial list.
 */
export async function fetchAllRows<T>(
  loadPage: (from: number, to: number) => PromiseLike<Page<T>>
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = []
  while (true) {
    const { data, error, count } = await loadPage(rows.length, rows.length + PAGE_SIZE - 1)
    if (error || !data) return { data: null, error }
    rows.push(...data)
    // Move on by the rows received, because the server's limit may be below PAGE_SIZE.
    if (data.length === 0 || (count !== null && rows.length >= count)) return { data: rows, error: null }
  }
}
