// Capability matrix for the DSH SessionHandle persistence contract. Every
// user-visible action gets its own availability flag plus a Chinese reason, so
// the UI can disable buttons honestly and the host routes can refuse with a
// stable error.
//
// Supported floor: DSH 0.2. The pre-0.1.3 `readFrom` / `locate` persistence
// generation is no longer supported, so there is exactly one shape to probe:
// `persistence.open(id)`. A host that does not expose it is reported as
// unsupported rather than silently degraded.
//
// Guiding rule (2026-09-06 user decision, unchanged): the handle-era contract
// exposes NO delete and NO relocation, so those two actions go through the
// guarded private-path derivation in src/handle-era-paths.js (backend root
// instance field → session directory structure → id ownership) plus
// handle-era-ops.js (writer probe, backup + rollback). Any derivation failure
// degrades to "unavailable" — the plugin never guesses a path.
//
// Action vocabulary (canonical):
//   readInspection        read/list/stat the stored log (read-only)
//   archive               archive/unarchive via workspaceRegistry (a marking op)
//   softTrash             move a session into the plugin recycle bin (log stays put)
//   restoreIndexedSession restore a trashed session after verifying the
//                         underlying stored session still exists
//   physicalPurge         irreversibly delete the stored log (guarded fs rm)
//   relocateSession       move a session across workspaces (changes header cwd)
//
// Short aliases (read / trash / restoreTrash / purge / move) are the names the
// client and the routes use.

const UNSUPPORTED_REASON = 'Requires DSH 0.2 or later (session handle API)'

function action(available, reason = null) {
  return { available: !!available, reason: available ? null : reason }
}

export function detectCapabilities({ persistence, workspaceRegistry }) {
  const handleApi = !!(persistence && typeof persistence.open === 'function')
  // root 必须直接读自后端实例字段（session-persistence-jsonl 的 `root`），
  // 拿不到整体降级——绝不猜路径。
  const handleEraRoot = !!(handleApi && persistence
    && typeof persistence.root === 'string' && persistence.root.length > 0)
  const canVerifyExistence = !!(handleApi
    || (persistence && typeof persistence.stat === 'function'))
  const workspaceInternals = !!(workspaceRegistry
    && workspaceRegistry.headers && workspaceRegistry.sessionPaths
    && typeof workspaceRegistry.replaceHeaderIndex === 'function')

  const rootReason = 'Cannot confirm the session storage root directory from the current DSH backend; the operation was stopped to protect data safety'
  const matrix = {
    readInspection: action(handleApi, UNSUPPORTED_REASON),
    archive: action(!!(workspaceRegistry && typeof workspaceRegistry.archiveSession === 'function'), 'The current DSH does not provide an archive API'),
    softTrash: action(handleApi, handleApi ? 'The current DSH cannot read sessions, so moving to Trash cannot be done safely' : UNSUPPORTED_REASON),
    // 恢复不无条件宣称可用：必须能校验底层会话仍存在，否则只会制造一条指向
    // 已消失日志的僵尸条目。
    restoreIndexedSession: action(canVerifyExistence, handleApi
      ? 'The current DSH cannot verify whether the underlying session exists, so restoring cannot be done safely'
      : UNSUPPORTED_REASON),
    physicalPurge: action(
      handleApi && handleEraRoot && canVerifyExistence,
      !handleApi ? UNSUPPORTED_REASON : handleEraRoot
        ? 'The current DSH version does not yet provide a verified, safe permanent-deletion capability; moving to Trash will not free up disk space'
        : 'Cannot confirm the session storage root directory from the current DSH backend; physical deletion was stopped to protect data safety',
    ),
    relocateSession: action(
      handleApi && handleEraRoot && workspaceInternals,
      !handleApi ? UNSUPPORTED_REASON : !workspaceInternals
        ? 'The current DSH does not expose the internal structure of the workspace registry, so groupings cannot be refreshed immediately after a cross-workspace move'
        : rootReason,
    ),
  }
  matrix.read = matrix.readInspection
  matrix.trash = matrix.softTrash
  matrix.restoreTrash = matrix.restoreIndexedSession
  matrix.purge = matrix.physicalPurge
  matrix.move = matrix.relocateSession

  return {
    persistence: handleApi ? 'session-handle' : 'unsupported',
    actions: matrix,
  }
}

export function requireCapability(capabilities, name) {
  const value = capabilities && capabilities.actions && capabilities.actions[name]
  if (value && value.available) return
  const error = new Error((value && value.reason) || `The current environment does not support ${name}`)
  error.status = 409
  error.code = 'DSM_CAPABILITY_UNAVAILABLE'
  throw error
}