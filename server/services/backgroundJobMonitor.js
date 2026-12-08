const jobs = new Map()

function registerJob(name, intervalMs) {
  const existing = jobs.get(name)
  jobs.set(name, {
    name,
    intervalMs,
    status: 'running',
    lastStartedAt: existing?.lastStartedAt || null,
    lastCompletedAt: existing?.lastCompletedAt || null,
    lastErrorAt: existing?.lastErrorAt || null,
    lastError: existing?.lastError || null,
    running: existing?.running || false,
  })
}

async function runJob(name, task) {
  const job = jobs.get(name)
  if (!job) throw new Error(`Background job "${name}" has not been registered.`)
  job.running = true
  job.lastStartedAt = new Date()
  try {
    const result = await task()
    job.lastCompletedAt = new Date()
    job.lastError = null
    job.lastErrorAt = null
    return result
  } catch (error) {
    job.lastErrorAt = new Date()
    job.lastError = error.name || 'Background job failed'
    throw error
  } finally {
    job.running = false
  }
}

function stopJob(name) {
  const job = jobs.get(name)
  if (job) {
    job.status = 'stopped'
    job.running = false
  }
}

function getBackgroundJobStatus() {
  return [...jobs.values()].map((job) => ({ ...job }))
}

module.exports = { registerJob, runJob, stopJob, getBackgroundJobStatus }
