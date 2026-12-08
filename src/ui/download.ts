/** On touch devices the share sheet is the reliable way to save a file (iOS home screen). */
export function saveFile(name: string, content: BlobPart, type: string) {
  const file = new File([content], name, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch((error: unknown) => {
      if ((error as Error).name !== 'AbortError') downloadFile(file)
    })
  } else {
    downloadFile(file)
  }
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
