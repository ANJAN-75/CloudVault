import { useState } from 'react'
import { QueryClient, useInfiniteQuery } from '@tanstack/react-query'
import { listFiles } from '../api/file.api.js'

export function useFileList(userId) {
  const [queryClient] = useState(() => new QueryClient())
  const queryKey = ['files', userId]
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => listFiles({ cursor: pageParam, signal }),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
  }, queryClient)

  function refreshFiles() {
    return queryClient.resetQueries({ queryKey, exact: true })
  }

  function refreshAfterDeletion() {
    return Promise.all([
      refreshFiles(),
      queryClient.invalidateQueries({ queryKey: ['storage', userId], exact: true }),
    ])
  }

  return { query, refreshFiles, refreshAfterDeletion }
}
