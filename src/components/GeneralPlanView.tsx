import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FolderOpen,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { Member, Project, Task, TaskStatus, WeeklyPlan } from '../types';
import {
  formatDateVN,
  formatRelativeDateTimeVN,
  formatWeekLabelVN,
  formatWeekRangeVN,
  isTaskCarriedOverForWeek,
  isTaskOverdue,
  matchesWeekFilter,
  sortTasksOverdueAndRecency,
  TASK_STATUSES,
} from '../utils/formatters';
import { exportGeneralWeeklyPlanPdf } from '../utils/pdfExport';
import { Avatar } from './Avatar';
import {
  InlineStatusSelect,
  OverdueTag,
  PriorityLabel,
  STATUS_CONFIG,
} from './StatusControl';
import { WeekFilterControl } from './WeekFilterControl';

interface GeneralPlanViewProps {
  weekKey: string;
  onChangeWeek: (nextWeekKey: string) => void;
  includeOverdueCarried: boolean;
  onToggleOverdueCarried: () => void;
  generalPlan?: WeeklyPlan;
  loadingPlans: boolean;
  projects: Project[];
  members: Member[];
  tasks: Task[];
  canEditPlan: boolean; // Admin only
  canEditTasks: boolean; // Admin or Member
  onSaveGeneralPlan: (draft: {
    focus: string;
    goals: string;
    blockers: string;
  }) => Promise<void>;
  onChangeTaskStatus: (taskId: string, status: TaskStatus) => void;
  onEditTask: (task: Task) => void;
  onCreateTask: () => void;
  onOpenProject: (projectId: string) => void;
  onExportNotify?: (text: string, type?: 'success' | 'error') => void;
}

export const GeneralPlanView: React.FC<GeneralPlanViewProps> = ({
  weekKey,
  onChangeWeek,
  includeOverdueCarried,
  onToggleOverdueCarried,
  generalPlan,
  loadingPlans,
  projects,
  members,
  tasks,
  canEditPlan,
  canEditTasks,
  onSaveGeneralPlan,
  onChangeTaskStatus,
  onEditTask,
  onCreateTask,
  onOpenProject,
  onExportNotify,
}) => {
  const [focus, setFocus] = useState('');
  const [goals, setGoals] = useState('');
  const [blockers, setBlockers] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  // Task filters
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    setFocus(generalPlan?.focus || '');
    setGoals(generalPlan?.goals || '');
    setBlockers(generalPlan?.blockers || '');
  }, [weekKey, generalPlan?.id, generalPlan?.updatedAt, generalPlan?.focus, generalPlan?.goals, generalPlan?.blockers]);

  const isDirty =
    focus !== (generalPlan?.focus || '') ||
    goals !== (generalPlan?.goals || '') ||
    blockers !== (generalPlan?.blockers || '');

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach((m) => map.set(m.id, m));
    return map;
  }, [members]);

  const weekTasks = useMemo(
    () =>
      tasks.filter((t) => matchesWeekFilter(t, weekKey, includeOverdueCarried)),
    [tasks, weekKey, includeOverdueCarried]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortTasksOverdueAndRecency(
      weekTasks.filter((t) => {
        if (projectFilter !== 'all' && t.projectId !== projectFilter) return false;
        if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (q) {
          const projName = projectMap.get(t.projectId)?.name.toLowerCase() || '';
          const memName = memberMap.get(t.assigneeId)?.name.toLowerCase() || '';
          const hit =
            t.title.toLowerCase().includes(q) ||
            (t.taskCode || '').toLowerCase().includes(q) ||
            (t.dossierCode || '').toLowerCase().includes(q) ||
            projName.includes(q) ||
            memName.includes(q);
          if (!hit) return false;
        }
        return true;
      })
    );
  }, [weekTasks, projectFilter, assigneeFilter, statusFilter, searchQuery, projectMap, memberMap]);

  const stats = useMemo(() => {
    const todo = weekTasks.filter((t) => t.status === 'Cần làm').length;
    const inProgress = weekTasks.filter((t) => t.status === 'Đang thực hiện').length;
    const review = weekTasks.filter((t) => t.status === 'Chờ duyệt').length;
    const done = weekTasks.filter((t) => t.status === 'Hoàn thành').length;
    const overdue = weekTasks.filter((t) => isTaskOverdue(t)).length;
    return { total: weekTasks.length, todo, inProgress, review, done, overdue };
  }, [weekTasks]);

  const hasTaskFilters =
    searchQuery.trim() !== '' ||
    projectFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    statusFilter !== 'all';

  const handleSave = async () => {
    if (!canEditPlan || saving) return;
    setSaving(true);
    try {
      await onSaveGeneralPlan({ focus, goals, blockers });
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const fileName = await exportGeneralWeeklyPlanPdf({
        weekKey,
        includeOverdueCarried,
        plan: generalPlan,
        tasks,
        projects,
        members,
      });
      onExportNotify?.(`Đã xuất PDF kế hoạch chung (${fileName}).`);
    } catch (err) {
      onExportNotify?.(
        err instanceof Error ? err.message : 'Không thể xuất tệp PDF kế hoạch tuần.',
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCopyPath = async (
    e: React.MouseEvent,
    taskId: string,
    path: string
  ) => {
    e.stopPropagation();
    if (!path || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(path);
      setCopiedTaskId(taskId);
      window.setTimeout(() => {
        setCopiedTaskId((cur) => (cur === taskId ? null : cur));
      }, 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const periodLabel = formatWeekLabelVN(weekKey);
  const rangeLabel = formatWeekRangeVN(weekKey);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kế hoạch chung
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Trọng tâm và danh sách công việc toàn công ty trong {periodLabel} ({rangeLabel}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exporting}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>Xuất PDF tuần</span>
          </button>
        </div>
      </div>

      {/* Week Selector Bar */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <WeekFilterControl
          weekKey={weekKey}
          onChangeWeek={onChangeWeek}
          includeOverdueCarried={includeOverdueCarried}
          onToggleOverdueCarried={onToggleOverdueCarried}
        />
      </div>

      {/* Weekly General Focus Card */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Trọng tâm &amp; mục tiêu chung — {periodLabel}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {loadingPlans
                ? 'Đang tải ghi chú tuần...'
                : generalPlan?.updatedAt
                ? `Cập nhật ${formatRelativeDateTimeVN(generalPlan.updatedAt)}${
                    generalPlan.updatedByName ? ` · bởi ${generalPlan.updatedByName}` : ''
                  }`
                : 'Chưa có ghi chú trọng tâm cho tuần này.'}
              {!canEditPlan && (
                <span>
                  {' '}
                  · Chỉ Quản trị viên chỉnh sửa mục này
                </span>
              )}
            </p>
          </div>

          {canEditPlan && (
            <div className="flex items-center gap-2 shrink-0">
              {isDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setFocus(generalPlan?.focus || '');
                    setGoals(generalPlan?.goals || '');
                    setBlockers(generalPlan?.blockers || '');
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Hoàn tác</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || (!isDirty && Boolean(generalPlan))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Lưu kế hoạch tuần</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Trọng tâm tuần
            </label>
            <textarea
              rows={3}
              value={focus}
              disabled={!canEditPlan}
              maxLength={1500}
              onChange={(e) => setFocus(e.target.value)}
              placeholder={
                canEditPlan
                  ? 'Các hạng mục ưu tiên hàng đầu của toàn công ty tuần này...'
                  : 'Chưa có nội dung trọng tâm tuần.'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Mục tiêu / sản phẩm đầu ra
            </label>
            <textarea
              rows={3}
              value={goals}
              disabled={!canEditPlan}
              maxLength={1500}
              onChange={(e) => setGoals(e.target.value)}
              placeholder={
                canEditPlan
                  ? 'Hồ sơ, bản vẽ hoặc mốc nghiệm thu cần chốt trong tuần...'
                  : 'Chưa có mục tiêu đầu ra.'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Lưu ý / vướng mắc phối hợp
            </label>
            <textarea
              rows={3}
              value={blockers}
              disabled={!canEditPlan}
              maxLength={1500}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder={
                canEditPlan
                  ? 'Các điểm nghẽn liên bộ phận, lịch họp hoặc lưu ý rủi ro...'
                  : 'Chưa có lưu ý phối hợp.'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Tổng việc tuần', value: stats.total, tone: 'text-slate-900' },
          { label: 'Cần làm', value: stats.todo, tone: 'text-slate-700' },
          { label: 'Đang thực hiện', value: stats.inProgress, tone: 'text-blue-700' },
          { label: 'Chờ duyệt', value: stats.review, tone: 'text-amber-700' },
          { label: 'Hoàn thành', value: stats.done, tone: 'text-emerald-700' },
          {
            label: 'Quá hạn',
            value: stats.overdue,
            tone: stats.overdue > 0 ? 'text-rose-700' : 'text-slate-400',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <div className="text-xs font-medium text-slate-500">{item.label}</div>
            <div
              className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${item.tone}`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Auto-Pulled Weekly Tasks Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Công việc trong {periodLabel}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hiển thị {filteredTasks.length} / {weekTasks.length} công việc
                {includeOverdueCarried ? ' (gồm việc tồn đọng quá hạn từ tuần trước)' : ''}.
              </p>
            </div>
            {canEditTasks && (
              <button
                type="button"
                onClick={onCreateTask}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm công việc</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã việc, hồ sơ, dự án, nhân sự..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">Tất cả dự án</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">Tất cả nhân sự</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">Tất cả trạng thái</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {hasTaskFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setProjectFilter('all');
                  setAssigneeFilter('all');
                  setStatusFilter('all');
                }}
                className="h-9 rounded-lg px-2.5 text-xs font-medium text-blue-600 hover:bg-blue-50 whitespace-nowrap"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              Không có công việc nào trong {periodLabel} phù hợp bộ lọc.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Bạn có thể chuyển sang tuần khác, bật gộp việc tồn đọng quá hạn hoặc tạo công việc mới có hạn trong tuần này.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Công việc</th>
                  <th className="py-2.5 px-3">Mã hồ sơ</th>
                  <th className="py-2.5 px-3">Dự án</th>
                  <th className="py-2.5 px-3">Người thực hiện</th>
                  <th className="py-2.5 px-3">Ưu tiên</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Hạn chót</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.map((task) => {
                  const project = projectMap.get(task.projectId);
                  const member = memberMap.get(task.assigneeId);
                  const overdue = isTaskOverdue(task);
                  const carried = isTaskCarriedOverForWeek(task, weekKey);
                  const statusCfg = STATUS_CONFIG[task.status];
                  const isUrl = Boolean(
                    task.dossierPath && /^https?:\/\//i.test(task.dossierPath)
                  );

                  return (
                    <tr
                      key={task.id}
                      onClick={() => onEditTask(task)}
                      className="cursor-pointer hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3 max-w-[320px]">
                        <div className="flex items-start gap-2">
                          {task.taskCode && (
                            <span className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold text-blue-700">
                              {task.taskCode}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 leading-snug">
                              {task.title}
                            </div>
                            {carried && (
                              <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                                Tồn đọng từ tuần trước
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td
                        className="py-3 px-3 whitespace-nowrap"
                        onClick={task.dossierPath ? (e) => e.stopPropagation() : undefined}
                      >
                        {task.dossierCode ? (
                          <div className="font-mono text-[11px] font-medium text-slate-800">
                            {task.dossierCode}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                        {task.dossierPath ? (
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <FolderOpen className="h-3 w-3 shrink-0" />
                            {isUrl ? (
                              <a
                                href={task.dossierPath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="max-w-[140px] truncate text-blue-600 hover:underline"
                                title={task.dossierPath}
                              >
                                Mở liên kết
                              </a>
                            ) : (
                              <span
                                className="max-w-[120px] truncate font-mono"
                                title={task.dossierPath}
                              >
                                {task.dossierPath}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) =>
                                handleCopyPath(e, task.id, task.dossierPath!)
                              }
                              className="text-slate-400 hover:text-slate-800"
                              title="Sao chép đường dẫn"
                            >
                              {copiedTaskId === task.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                            {isUrl && (
                              <a
                                href={task.dossierPath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-slate-400 hover:text-blue-600"
                                title="Mở trong tab mới"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ) : task.status === 'Chờ duyệt' ? (
                          <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                            Thiếu đường dẫn hồ sơ
                          </div>
                        ) : null}
                      </td>

                      <td
                        className="py-3 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {project ? (
                          <button
                            type="button"
                            onClick={() => onOpenProject(project.id)}
                            className="font-medium text-slate-700 hover:text-blue-600 hover:underline"
                          >
                            {project.name}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {member ? (
                          <div className="inline-flex items-center gap-2">
                            <Avatar name={member.name} color={member.color} size="sm" />
                            <span className="font-medium text-slate-800">
                              {member.name}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">Chưa giao</span>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <PriorityLabel priority={task.priority} />
                      </td>

                      <td
                        className="py-3 px-3 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEditTasks ? (
                          <InlineStatusSelect
                            value={task.status}
                            onChange={(status) => onChangeTaskStatus(task.id, status)}
                          />
                        ) : (
                          <span className={`font-medium ${statusCfg.textClass}`}>
                            {task.status}
                          </span>
                        )}
                      </td>

                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div
                          className={`font-mono tabular-nums ${
                            overdue ? 'font-semibold text-rose-700' : 'text-slate-700'
                          }`}
                        >
                          {formatDateVN(task.dueDate)}
                        </div>
                        {overdue && (
                          <div className="mt-0.5 flex justify-end">
                            <OverdueTag />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
