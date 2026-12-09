export function createFileController(fileService) {
  async function requestUpload(req, res) {
    const upload = await fileService.requestUpload(req.user.id, req.body)
    res.status(201).json(upload)
  }

  return { requestUpload }
}
