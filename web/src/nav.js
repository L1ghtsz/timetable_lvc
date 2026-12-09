import { isMock, forgetLastJob } from './api.js';

// Keeps ?mock=1 when moving between pages.
export function pageHref(path) {
  return isMock() ? `${path}?mock=1` : path;
}

export function goTo(router, path) {
  return router.push({ path, query: isMock() ? { mock: '1' } : {} });
}

export function goLost(router) {
  forgetLastJob();
  return router.replace({ path: '/upload', query: isMock() ? { mock: '1', lost: '1' } : { lost: '1' } });
}
