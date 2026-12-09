import SessionGate from '../../../auth/components/SessionGate'
import { Button } from '../../../components/ui/button'
import FileUpload from '../components/FileUpload'
import '../upload.css'

export default function UploadPage() {
  return (
    <section aria-labelledby="upload-heading" className="w-full max-w-xl min-w-0 text-vault-text">
      <a className="inline-flex min-h-11 items-center text-sm text-vault-cream underline-offset-4 hover:underline" href="/">Back to account</a>
      <div className="mt-2 rounded-xl border border-solid border-vault-line/70 bg-vault-panel p-4 sm:p-7">
        <h1 id="upload-heading" className="m-0 text-2xl leading-tight font-semibold tracking-tight sm:text-3xl">Upload a file</h1>
        <div className="mt-4">
          <SessionGate renderError={(message, retry) => (
            <div className="grid justify-items-start gap-3">
              <p role="alert" className="m-0 text-sm text-vault-error">{message}</p>
              <Button variant="outline" onClick={retry}>Retry session check</Button>
            </div>
          )}>
            {() => (
              <>
                <p className="mt-0 mb-4 text-sm text-vault-muted">Preview mode. Files stay on this device.</p>
                <FileUpload />
              </>
            )}
          </SessionGate>
        </div>
      </div>
    </section>
  )
}
