export function createFileController(fileService) {
  async function requestUpload(req, res) {
    const upload = await fileService.requestUpload(req.user.id, req.body)
    res.status(201).json(upload)
  }

  async function completeUpload(req, res) {
    const file = await fileService.completeUpload(req.user.id, req.params.id)
    res.status(200).json(file)
  }

  async function cancelUpload(req, res) {
    res.status(await fileService.requestCleanup(req.user.id, req.params.id, 'cancel')).end()
  }

  async function deleteFile(req, res) {
    res.status(await fileService.requestCleanup(req.user.id, req.params.id, 'delete')).end()
  }

  return { requestUpload, completeUpload, cancelUpload, deleteFile }
}
