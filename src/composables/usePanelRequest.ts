import { watch } from 'vue'

/** Start the first read while Vue loads the panel. Only that mount can use
 * the response. Refreshes and later visits always read the current state. */
export function usePanelRequest<T>(active: () => boolean, request: (signal?: AbortSignal) => Promise<T>) {
  let pending: Promise<T> | undefined
  let controller: AbortController | undefined
  watch(active, (open, _, onCleanup) => {
    if (!open) return
    controller = new AbortController()
    onCleanup(() => {
      controller?.abort()
      controller = undefined
      pending = undefined
    })
    pending = request(controller.signal)
    // The user can leave before the component mounts. Keep the original
    // rejection for its normal error UI if it does mount.
    void pending?.catch(() => {})
  }, { immediate: true })

  return () => {
    const first = pending
    pending = undefined
    return first ?? request(controller?.signal)
  }
}
