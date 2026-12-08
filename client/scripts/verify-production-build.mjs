import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const outputDirectory = path.join(projectRoot, 'dist')
const requiredFiles = ['index.html', 'service-worker.js']
const forbiddenEnvironmentNames = /\b(?:JWT_SECRET|MONGODB_URI|GOOGLE_API_KEY|GEMINI_API_KEY|CLOUDINARY_CLOUD_NAME|CLOUDINARY_API_KEY|CLOUDINARY_API_SECRET|GEMINI_MODEL|TRUST_PROXY_HOPS)\b/

for (const file of requiredFiles) {
  const filePath = path.join(outputDirectory, file)
  try {
    await stat(filePath)
  } catch {
    throw new Error(`Production build is missing ${file}.`)
  }
}

async function findFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map((entry) => {
    const entryPath = path.join(directory, entry.name)
    return entry.isDirectory() ? findFiles(entryPath) : [entryPath]
  }))
  return nested.flat()
}

const files = await findFiles(outputDirectory)
for (const file of files) {
  const content = await readFile(file, 'utf8')
  if (forbiddenEnvironmentNames.test(content)) {
    throw new Error(`Server-only environment variable name found in ${path.relative(outputDirectory, file)}.`)
  }
}

console.log(`Production output verified (${files.length} files; no known server-only variable names found).`)
