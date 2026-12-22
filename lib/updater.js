'use strict'

const repository = 'https://github.com/dev-zerosky/szShare'

function githubManager() {
  const {UpdateManager, GithubSource} = require('velopack')
  // Velopack reads the installed architecture's channel from its local manifest.
  return new UpdateManager(new GithubSource(repository, undefined, false))
}

function createUpdater({manager, notify, busy}) {
  let state = {stage: 'idle'}
  let pending = null
  function change(stage, extra = {}) {
    state = {stage, ...extra}
    notify(state)
  }
  function ready(asset) {
    pending = asset
    change('ready', {version: asset.Version})
  }
  async function check() {
    if (!['idle', 'current', 'error'].includes(state.stage)) return
    change('checking')
    try {
      const cached = manager.getUpdatePendingRestart()
      if (cached) return ready(cached)
      const info = await manager.checkForUpdatesAsync()
      if (!info || info.IsDowngrade) return change('current')
      const target = info.TargetFullRelease
      if (target.PackageId !== manager.getAppId() || target.Type !== 'Full') {
        throw new Error('Unexpected release package')
      }
      change('downloading', {percent: 0})
      await manager.downloadUpdateAsync(info, percent => {
        if (state.stage === 'downloading') change('downloading', {percent})
      })
      ready(target)
    } catch (error) {
      console.warn('Update check failed:', error.message)
      change('error')
    }
  }

  function apply(restart) {
    if (!pending || busy() || state.stage !== 'ready') return false
    try {
      manager.waitExitThenApplyUpdate(pending, true, restart)
      change('applying')
      return true
    } catch (error) {
      console.warn('Could not start updater:', error.message)
      change('error')
      return false
    }
  }
  return {check, apply, status: () => state}
}

module.exports = {createUpdater, githubManager}
