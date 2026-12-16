// getOrCreate has been removed — use widgetSessions.boot instead.

export { getBySession, get, list, search, isOnline } from "./visitors/coreQueries";
export {
  listDirectory,
  getMergeHistory,
  getDirectoryDetail,
  findDuplicatesByEmail,
} from "./visitors/directoryQueries";
export { identify, updateLocation, setLanguage, heartbeat, merge } from "./visitors/mutations";
