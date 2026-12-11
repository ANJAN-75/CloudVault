import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { listFiles } from '../api/file.api.js'

export function useFileList(userId) {
  const queryClient = useQueryClient()
  const queryKey = ['files', userId]
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => listFiles({ cursor: pageParam, signal }),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
  })

  function refreshFiles() {
    return queryClient.resetQueries({ queryKey, exact: true })
  }

  return { query, refreshFiles }
}
