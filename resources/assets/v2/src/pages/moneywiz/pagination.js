export async function fetchAllPages(fetcher, params = {}, maxPages = null) {
    const first = await fetcher({...params, page: 1});
    const rows = [...(first.data ?? [])];
    const totalPages = first.meta?.pagination?.total_pages ?? 1;
    const lastPage = maxPages ? Math.min(totalPages, maxPages) : totalPages;

    for (let page = 2; page <= lastPage; page += 1) {
        const next = await fetcher({...params, page});
        rows.push(...(next.data ?? []));
    }

    return {data: rows};
}
