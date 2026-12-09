import { z } from 'zod'

export const maxFileSizeMiB = 25
const maxFileSize = maxFileSizeMiB * 1024 ** 2
const extensionsByMimeType = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'text/plain': ['.txt'],
}

export const acceptedFiles = Object.entries(extensionsByMimeType)
  .flatMap(([type, extensions]) => [type, ...extensions])
  .join(',')

const fileMetadataSchema = z.object({
  name: z.string()
    .refine((name) => !/[\p{Cc}/\\]/u.test(name), 'File names cannot contain control characters or path separators.')
    .trim()
    .min(1, 'Choose a file with a name.')
    .max(255, 'Choose a file with a name of up to 255 characters.')
    .refine((name) => name !== '.' && name !== '..', 'Choose a file with a valid name.'),
  size: z.number().int()
    .min(1, 'Choose a file that is not empty.')
    .max(maxFileSize, `Choose a file no larger than ${maxFileSizeMiB} MiB.`),
  type: z.enum(Object.keys(extensionsByMimeType), 'Choose a PDF, JPG, PNG or TXT file.'),
}).refine(({ name, type }) => extensionsByMimeType[type].some((extension) => name.toLowerCase().endsWith(extension)), {
  error: 'The file extension must match the declared file type.',
})

export const fileSelectionSchema = z.object({
  files: z.array(z.file({ error: 'Choose a valid file.' }))
    .min(1, 'Choose a file.')
    .max(1, 'Choose one file at a time.')
    .superRefine((files, context) => {
      if (files.length !== 1) return
      const [{ name, size, type }] = files
      const result = fileMetadataSchema.safeParse({ name, size, type })
      if (!result.success) {
        context.addIssue({ code: 'custom', message: result.error.issues[0].message })
      }
    }),
})
