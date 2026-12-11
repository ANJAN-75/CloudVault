import { parseFileListCursor } from './file.validation.js'

export function createFileController(fileService) {
  async function getQuota(req, res) {
    res.json(await fileService.getQuota(req.user.id))
  }

  async function listFiles(req, res) {
    const cursor = parseFileListCursor(req.query)
    res.json(await fileService.listFiles(req.user.id, cursor))
  }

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

  return { getQuota, listFiles, requestUpload, completeUpload, cancelUpload, deleteFile }
}
