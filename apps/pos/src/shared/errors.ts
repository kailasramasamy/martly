/** Electron wraps errors from the main process as "Error invoking remote method 'x': Error: msg". */
export function ipcErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, "")
}
