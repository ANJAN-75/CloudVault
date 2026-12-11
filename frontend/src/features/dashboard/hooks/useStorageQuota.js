import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getStorageQuota } from '../../files/api/file.api.js'

const cleanupRefreshMs = 10_000

export function useStorageQuota(userId) {
  const queryClient = useQueryClient()
  const queryKey = ['storage', userId]
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getStorageQuota({ signal }),
    retry: false,
    refetchInterval: ({ state }) => state.error?.status === 401 ? false : cleanupRefreshMs,
  })

  async function refreshQuota() {
    const filters = { queryKey, exact: true }
    await queryClient.cancelQueries(filters)
    return queryClient.invalidateQueries(filters)
  }

  return { query, refreshQuota }
}
