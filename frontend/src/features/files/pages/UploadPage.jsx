import { ArrowLeft, UploadCloud } from 'lucide-react'
import SessionGate from '../../../auth/components/SessionGate'
import { Button } from '../../../components/ui/button'
import { Card } from '../../../components/ui/card'
import { StatusMessage } from '../../../components/ui/status-message'
import FileUpload from '../components/FileUpload'
import '../upload.css'

export default function UploadPage() {
  return (
    <section aria-labelledby="upload-heading" className="w-full max-w-2xl min-w-0">
      <a className="inline-flex min-h-11 items-center gap-2 text-sm text-vault-blue underline-offset-4 hover:underline" href="/account">
        <ArrowLeft size={16} aria-hidden="true" /> Back to account
      </a>
      <Card className="mt-2">
        <header className="upload-panel-header">
          <span className="upload-panel-icon"><UploadCloud size={20} aria-hidden="true" /></span>
          <h1 id="upload-heading" className="m-0 text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">Upload a file</h1>
        </header>
        <div className="p-4 sm:p-6">
          <SessionGate renderError={(message, retry) => (
            <div className="grid justify-items-start gap-3">
              <StatusMessage tone="error">{message}</StatusMessage>
              <Button className="min-h-11" variant="outline" onClick={retry}>Retry session check</Button>
            </div>
          )}>
            {() => <FileUpload />}
          </SessionGate>
        </div>
      </Card>
    </section>
  )
}
