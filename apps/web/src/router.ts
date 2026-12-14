import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'dashboard', component: () => import('./views/DashboardView.vue'), meta: { title: '能力总览' } },
    { path: '/tasks', name: 'tasks', component: () => import('./views/TaskLibraryView.vue'), meta: { title: '任务库' } },
    { path: '/agents', name: 'agents', component: () => import('./views/AgentsView.vue'), meta: { title: 'Agent 管理' } },
    { path: '/experiments', name: 'experiments', component: () => import('./views/ExperimentsView.vue'), meta: { title: '实验管理' } },
    { path: '/experiments/:id', name: 'experiment-detail', component: () => import('./views/ExperimentDetailView.vue'), meta: { title: '实验详情' } },
    { path: '/trials', name: 'trials', component: () => import('./views/TrialsView.vue'), meta: { title: '执行记录' } },
    { path: '/trials/:id', name: 'trial-detail', component: () => import('./views/TrialDetailView.vue'), meta: { title: '执行详情' } },
    { path: '/evaluation-runs/:id', component: () => import('./views/EvaluationRunView.vue'), meta: {title: '评价证据'} },
    { path: '/operations', component: () => import('./views/OperationsView.vue'), meta: {title: '运行状态'} },
    { path: '/benchmarks', redirect: {path:'/tasks',query:{tab:'review'}} },
    { path: '/evaluations', name: 'evaluations', component: () => import('./views/EvaluationsView.vue'), meta: { title: '评价记录' } },
    { path: '/regressions', component: () => import('./views/RegressionsView.vue'), meta: { title: '回归管理' } },
    { path: '/insights', component:()=>import('./views/InsightsView.vue'), meta:{title:'趋势与报告'} },
    { path: '/compare', name: 'compare', component: () => import('./views/CompareView.vue'), meta: { title: '对比分析' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router
