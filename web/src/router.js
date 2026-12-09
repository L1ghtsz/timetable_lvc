import { createRouter, createWebHistory } from 'vue-router';
import UploadView from './views/UploadView.vue';
import TimetableView from './views/TimetableView.vue';
import DashboardView from './views/DashboardView.vue';
import NotFoundView from './views/NotFoundView.vue';

export const routes = [
  { path: '/', name: 'home', component: DashboardView },
  { path: '/upload', name: 'upload', component: UploadView, props: (route) => ({ lost: route.query.lost === '1' }) },
  { path: '/jobs/:id', name: 'timetable', component: TimetableView, props: true },
  { path: '/jobs/:id/dashboard', name: 'dashboard', component: DashboardView, props: true },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
];

export function createAppRouter(history = createWebHistory()) {
  return createRouter({ history, routes });
}
