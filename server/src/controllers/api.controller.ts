import { Router, type RequestHandler } from 'express';
import { attendanceRouter } from '../modules/attendance/attendance.routes';
import { auditRouter } from '../modules/audit/audit.routes';
import { authRouter } from '../modules/auth/auth.routes';
import { checklistsRouter } from '../modules/checklists/checklists.routes';
import { clientsRouter } from '../modules/clients/clients.routes';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes';
import { feedbackRouter } from '../modules/feedback/feedback.routes';
import { financeRouter } from '../modules/finance/finance.routes';
import { hiresRouter } from '../modules/hires/hires.routes';
import { inventoryRouter } from '../modules/inventory/inventory.routes';
import { leaveRouter } from '../modules/leave/leave.routes';
import { notificationsRouter } from '../modules/notifications/notifications.routes';
import { payrollRouter, taxSettingsRouter } from '../modules/payroll/payroll.routes';
import { peopleRouter } from '../modules/people/people.routes';
import { projectsRouter } from '../modules/projects/projects.routes';
import { publicRouter } from '../modules/public/public.routes';
import { reportsRouter } from '../modules/reports/reports.routes';
import { invoicesRouter, quotationsRouter, receiptsRouter } from '../modules/sales/sales.routes';
import { settingsRouter } from '../modules/settings/settings.routes';
import { tasksRouter } from '../modules/tasks/tasks.routes';
import { usersRouter } from '../modules/users/users.routes';

type ApiLimiters = {
  api: RequestHandler;
  auth: RequestHandler;
  public: RequestHandler;
};

/** HTTP controller that mounts the feature modules behind their API policies. */
export function createApiController({ api, auth, public: publicLimit }: ApiLimiters): Router {
  const router = Router();
  router.use('/auth', auth, authRouter);
  router.use('/public', publicLimit, (_req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  }, publicRouter);
  router.use('/', api);
  router.use('/users', usersRouter);
  router.use('/checklists', checklistsRouter);
  router.use('/clients', clientsRouter);
  router.use('/projects', projectsRouter);
  router.use('/tasks', tasksRouter);
  router.use('/feedback', feedbackRouter);
  router.use('/notifications', notificationsRouter);
  router.use('/finance', financeRouter);
  router.use('/inventory', inventoryRouter);
  router.use('/hires', hiresRouter);
  router.use('/people', peopleRouter);
  router.use('/attendance', attendanceRouter);
  router.use('/leave', leaveRouter);
  router.use('/quotations', quotationsRouter);
  router.use('/invoices', invoicesRouter);
  router.use('/receipts', receiptsRouter);
  router.use('/payroll', payrollRouter);
  router.use('/tax-settings', taxSettingsRouter);
  router.use('/settings', settingsRouter);
  router.use('/audit', auditRouter);
  router.use('/dashboard', dashboardRouter);
  router.use('/reports', reportsRouter);
  return router;
}
