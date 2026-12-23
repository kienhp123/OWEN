import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FolderOpen,
  Loader2,
  RotateCcw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { AuthUser, Member, Project, Task, TaskStatus, WeeklyPlan } from '../types';
import {
  formatDateVN,
  formatRelativeDateTimeVN,
  formatWeekLabelVN,
  formatWeekRangeVN,
  isTaskCarriedOverForWeek,
  isTaskOverdue,
  matchesWeekFilter,
  sortTasksOverdueAndRecency,
} from '../utils/formatters';
import {
  exportAllMembersWeeklyPlansPdf,
  exportMemberWeeklyPlanPdf,
} from '../utils/pdfExport';
import { Avatar } from './Avatar';
import {
  InlineStatusSelect,
  OverdueTag,
  PriorityLabel,
  STATUS_CONFIG,
} from './StatusControl';
import { WeekFilterControl } from './WeekFilterControl';

interface PersonalPlanViewProps {
  currentUser: AuthUser;
  weekKey: string;
  onChangeWeek: (nextWeekKey: string) => void;
  includeOverdueCarried: boolean;
  onToggleOverdueCarried: () => void;
  plansByMemberId: Map<string, WeeklyPlan>;
  loadingPlans: boolean;
  projects: Project[];
  members: Member[];
  tasks: Task[];
  canEditTasks: boolean; // Admin or Member
  onSaveMemberPlan: (
    member: Member,
    draft: { focus: string; goals: string; blockers: string }
  ) => Promise<void>;
  onChangeTaskStatus: (taskId: string, status: TaskStatus) => void;
  onEditTask: (task: Task) => void;
  onOpenProject: (projectId: string) => void;
  onExportNotify?: (text: string, type?: 'success' | 'error') => void;
}

function isPlanUpdated(plan?: WeeklyPlan): boolean {
  return Boolean(
    plan &&
      (plan.focus.trim() || plan.goals.trim() || plan.blockers.trim())
  );
}

export const PersonalPlanView: React.FC<PersonalPlanViewProps> = ({
  currentUser,
  weekKey,
  onChangeWeek,
  includeOverdueCarried,
  onToggleOverdueCarried,
  plansByMemberId,
  loadingPlans,
  projects,
  members,
  tasks,
  canEditTasks,
  onSaveMemberPlan,
  onChangeTaskStatus,
  onEditTask,
  onOpenProject,
  onExportNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const currentUserEmail = currentUser.email.trim().toLowerCase();

  const myMemberRecord = useMemo(
    () =>
      members.find(
        (m) => m.email.trim().toLowerCase() === currentUserEmail
      ) || null,
    [members, currentUserEmail]
  );

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyNotUpdated, setOnlyNotUpdated] = useState(false);

  // Detail draft state
  const [focus, setFocus] = useState('');
  const [goals, setGoals] = useState('');
  const [blockers, setBlockers] = useState('');
  const [saving, setSaving] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId]
  );

  // Auto-clear selection if member was deleted
  useEffect(() => {
    if (selectedMemberId && !members.some((m) => m.id === selectedMemberId)) {
      setSelectedMemberId(null);
    }
  }, [members, selectedMemberId]);

  const selectedMemberPlan = selectedMember
    ? plansByMemberId.get(selectedMember.id)
    : undefined;

  useEffect(() => {
    setFocus(selectedMemberPlan?.focus || '');
    setGoals(selectedMemberPlan?.goals || '');
    setBlockers(selectedMemberPlan?.blockers || '');
  }, [
    weekKey,
    selectedMember?.id,
    selectedMemberPlan?.updatedAt,
    selectedMemberPlan?.focus,
    selectedMemberPlan?.goals,
    selectedMemberPlan?.blockers,
  ]);

  const canEditSelectedMemberPlan = useMemo(() => {
    if (!selectedMember) return false;
    if (isAdmin) return true;
    return (
      currentUser.role === 'member' &&
      selectedMember.email.trim().toLowerCase() === currentUserEmail
    );
  }, [selectedMember, isAdmin, currentUser.role, currentUserEmail]);

  const isDirty =
    focus !== (selectedMemberPlan?.focus || '') ||
    goals !== (selectedMemberPlan?.goals || '') ||
    blockers !== (selectedMemberPlan?.blockers || '');

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const weekTasks = useMemo(
    () =>
      tasks.filter((t) => matchesWeekFilter(t, weekKey, includeOverdueCarried)),
    [tasks, weekKey, includeOverdueCarried]
  );

  const allMemberRows = useMemo(() => {
    const rows = members.map((member) => {
      const assigned = weekTasks.filter((t) => t.assigneeId === member.id);
      const todo = assigned.filter((t) => t.status === 'Cần làm').length;
      const inProgress = assigned.filter((t) => t.status === 'Đang thực hiện').length;
      const review = assigned.filter((t) => t.status === 'Chờ duyệt').length;
      const done = assigned.filter((t) => t.status === 'Hoàn thành').length;
      const overdue = assigned.filter((t) => isTaskOverdue(t)).length;
      const plan = plansByMemberId.get(member.id);
      const updated = isPlanUpdated(plan);
      const isMe = member.email.trim().toLowerCase() === currentUserEmail;

      return {
        member,
        plan,
        updated,
        isMe,
        total: assigned.length,
        todo,
        inProgress,
        review,
        done,
        overdue,
      };
    });

    // Put current user's row on top, then overdue descending, then total tasks descending, then name
    return rows.sort((a, b) => {
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      if (b.overdue !== a.overdue) return b.overdue - a.overdue;
      if (b.total !== a.total) return b.total - a.total;
      return a.member.name.localeCompare(b.member.name, 'vi');
    });
  }, [members, weekTasks, plansByMemberId, currentUserEmail]);

  const updatedCount = useMemo(
    () => allMemberRows.filter((r) => r.updated).length,
    [allMemberRows]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMemberRows.filter((row) => {
      if (onlyNotUpdated && row.updated) return false;
      if (q) {
        const hit =
          row.member.name.toLowerCase().includes(q) ||
          row.member.role.toLowerCase().includes(q) ||
          row.member.email.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [allMemberRows, searchQuery, onlyNotUpdated]);

  const selectedMemberTasks = useMemo(() => {
    if (!selectedMember) return [];
    return sortTasksOverdueAndRecency(
      weekTasks.filter((t) => t.assigneeId === selectedMember.id)
    );
  }, [selectedMember, weekTasks]);

  const handleSave = async () => {
    if (!selectedMember || !canEditSelectedMemberPlan || saving) return;
    setSaving(true);
    try {
      await onSaveMemberPlan(selectedMember, { focus, goals, blockers });
    } finally {
      setSaving(false);
    }
  };

  const handleExportOne = async (e: React.MouseEvent, member: Member) => {
    e.stopPropagation();
    if (exportingKey) return;
    setExportingKey(member.id);
    try {
      const fileName = await exportMemberWeeklyPlanPdf({
        member,
        weekKey,
        includeOverdueCarried,
        plan: plansByMemberId.get(member.id),
        tasks,
        projects,
      });
      onExportNotify?.(`Đã xuất PDF kế hoạch tuần cho ${member.name} (${fileName}).`);
    } catch (err) {
      onExportNotify?.(
        err instanceof Error ? err.message : 'Không thể xuất tệp PDF.',
        'error'
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportAll = async () => {
    if (exportingKey || members.length === 0) return;
    setExportingKey('all');
    try {
      const fileName = await exportAllMembersWeeklyPlansPdf({
        members,
        weekKey,
        includeOverdueCarried,
        plansByMemberId,
        tasks,
        projects,
      });
      onExportNotify?.(
        `Đã xuất PDF kế hoạch tuần cho ${members.length} thành viên (${fileName}).`
      );
    } catch (err) {
      onExportNotify?.(
        err instanceof Error ? err.message : 'Không thể xuất tệp PDF.',
        'error'
      );
    } finally {
      setExportingKey(null);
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
            Kế hoạch cá nhân
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tổng hợp đầy đủ {members.length} thành viên công ty trong {periodLabel} ({rangeLabel}) ·{' '}
            <span className="font-medium text-slate-700 tabular-nums">
              {updatedCount}/{members.length} đã cập nhật ghi chú tuần
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {members.length > 0 && (
            <button
              type="button"
              onClick={handleExportAll}
              disabled={exportingKey !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {exportingKey === 'all' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              <span>Xuất PDF tất cả (Tuần)</span>
            </button>
          )}
        </div>
      </div>

      {/* Email link reminder for Member accounts without a matching directory record */}
      {currentUser.role === 'member' && !myMemberRecord && members.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Email tài khoản của bạn (<strong>{currentUser.email}</strong>) chưa khớp với hồ sơ nào trong danh mục <strong>Nhân sự</strong>. Vui lòng nhờ Quản trị viên cập nhật email tương ứng trong mục Nhân sự để mở quyền tự chỉnh sửa kế hoạch cá nhân của bạn.
          </span>
        </div>
      )}

      {/* Week Filter + Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
        <WeekFilterControl
          weekKey={weekKey}
          onChangeWeek={onChangeWeek}
          includeOverdueCarried={includeOverdueCarried}
          onToggleOverdueCarried={onToggleOverdueCarried}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên, chức vụ, email..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyNotUpdated((v) => !v)}
            aria-pressed={onlyNotUpdated}
            className={`inline-flex h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              onlyNotUpdated
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {onlyNotUpdated ? 'Đang lọc: chưa cập nhật' : 'Chỉ người chưa cập nhật'}
          </button>
        </div>
      </div>

      {/* All Company Members Summary Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {members.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              Chưa có thành viên nào trong danh mục Nhân sự.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Hãy thêm nhân sự trước để theo dõi kế hoạch cá nhân theo tuần.
            </p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Không tìm thấy nhân sự phù hợp bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Thành viên</th>
                  <th className="py-2.5 px-3">Ghi chú tuần</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Tổng</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Cần làm</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Đang làm</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Chờ duyệt</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Xong</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Quá hạn</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRows.map((row) => {
                  const isSelected = selectedMemberId === row.member.id;
                  const isExportingRow = exportingKey === row.member.id;

                  return (
                    <tr
                      key={row.member.id}
                      onClick={() =>
                        setSelectedMemberId((cur) =>
                          cur === row.member.id ? null : row.member.id
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/60'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            name={row.member.name}
                            color={row.member.color}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900">
                                {row.member.name}
                              </span>
                              {row.isMe && (
                                <span className="text-[11px] font-medium text-blue-700">
                                  · Của bạn
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.member.role}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {loadingPlans ? (
                          <span className="text-slate-400">Đang tải...</span>
                        ) : row.updated ? (
                          <div>
                            <div className="font-medium text-emerald-700">
                              Đã cập nhật
                            </div>
                            {row.plan?.updatedAt && (
                              <div className="text-[11px] text-slate-400">
                                {formatRelativeDateTimeVN(row.plan.updatedAt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-amber-700 font-medium">
                            Chưa cập nhật
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">
                        {row.total}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-600 tabular-nums">
                        {row.todo}
                      </td>
                      <td className="py-3 px-3 text-right text-blue-700 tabular-nums">
                        {row.inProgress}
                      </td>
                      <td className="py-3 px-3 text-right text-amber-700 tabular-nums">
                        {row.review}
                      </td>
                      <td className="py-3 px-3 text-right text-emerald-700 tabular-nums">
                        {row.done}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {row.overdue > 0 ? (
                          <span className="font-semibold text-rose-700">
                            {row.overdue}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>

                      <td
                        className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedMemberId((cur) =>
                                cur === row.member.id ? null : row.member.id
                              )
                            }
                            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-blue-600 text-white'
                                : 'text-blue-600 hover:bg-blue-50'
                            }`}
                          >
                            {isSelected ? 'Đang xem' : 'Xem chi tiết'}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleExportOne(e, row.member)}
                            disabled={exportingKey !== null}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                            title={`Xuất PDF tuần của ${row.member.name}`}
                          >
                            {isExportingRow ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                            ) : (
                              <FileDown className="h-3.5 w-3.5 text-blue-600" />
                            )}
                            <span>PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Expandable Member Weekly Plan Detail Panel */}
      {selectedMember && (
        <section className="rounded-xl border border-blue-200 bg-white overflow-hidden">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 bg-blue-50/40 px-5 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                name={selectedMember.name}
                color={selectedMember.color}
                size="md"
              />
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {selectedMember.name} — Kế hoạch {periodLabel}
                </h2>
                <p className="text-xs text-slate-600 truncate">
                  {selectedMember.role} · {selectedMember.email}
                  {selectedMemberPlan?.updatedAt
                    ? ` · Cập nhật ${formatRelativeDateTimeVN(
                        selectedMemberPlan.updatedAt
                      )}`
                    : ' · Chưa cập nhật ghi chú tuần'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => handleExportOne(e, selectedMember)}
                disabled={exportingKey !== null}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
              >
                {exportingKey === selectedMember.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                <span>Xuất PDF tuần</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMemberId(null)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                <span>Đóng</span>
              </button>
            </div>
          </div>

          {/* Personal Weekly Focus Editor */}
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                {canEditSelectedMemberPlan
                  ? 'Bạn có quyền cập nhật ghi chú kế hoạch tuần cho nhân sự này.'
                  : 'Chế độ chỉ xem — mỗi thành viên chỉ cập nhật được kế hoạch cá nhân của mình (hoặc do Quản trị viên hỗ trợ).'}
              </p>

              {canEditSelectedMemberPlan && (
                <div className="flex items-center gap-2">
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setFocus(selectedMemberPlan?.focus || '');
                        setGoals(selectedMemberPlan?.goals || '');
                        setBlockers(selectedMemberPlan?.blockers || '');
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
                    disabled={saving || (!isDirty && Boolean(selectedMemberPlan))}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>Lưu ghi chú tuần</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Việc ưu tiên tuần này
                </label>
                <textarea
                  rows={3}
                  value={focus}
                  disabled={!canEditSelectedMemberPlan}
                  maxLength={1500}
                  onChange={(e) => setFocus(e.target.value)}
                  placeholder={
                    canEditSelectedMemberPlan
                      ? 'Liệt kê các đầu việc quan trọng nhất cần tập trung...'
                      : 'Chưa cập nhật.'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Mục tiêu dự kiến hoàn thành
                </label>
                <textarea
                  rows={3}
                  value={goals}
                  disabled={!canEditSelectedMemberPlan}
                  maxLength={1500}
                  onChange={(e) => setGoals(e.target.value)}
                  placeholder={
                    canEditSelectedMemberPlan
                      ? 'Kết quả/bản vẽ dự kiến bàn giao cuối tuần...'
                      : 'Chưa cập nhật.'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Đề xuất / khó khăn cần hỗ trợ
                </label>
                <textarea
                  rows={3}
                  value={blockers}
                  disabled={!canEditSelectedMemberPlan}
                  maxLength={1500}
                  onChange={(e) => setBlockers(e.target.value)}
                  placeholder={
                    canEditSelectedMemberPlan
                      ? 'Thông tin còn thiếu, vướng mắc kỹ thuật cần hỗ trợ...'
                      : 'Chưa cập nhật.'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Member's Auto-Pulled Weekly Tasks */}
          <div>
            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 text-xs font-semibold text-slate-700">
              Danh sách công việc trong {periodLabel} ({selectedMemberTasks.length} việc)
            </div>

            {selectedMemberTasks.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-500">
                {selectedMember.name} chưa có công việc nào có hạn trong {periodLabel}
                {includeOverdueCarried ? ' hoặc tồn đọng quá hạn.' : '.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                      <th className="py-2.5 pl-5 pr-3">Công việc</th>
                      <th className="py-2.5 px-3">Mã hồ sơ</th>
                      <th className="py-2.5 px-3">Dự án</th>
                      <th className="py-2.5 px-3">Ưu tiên</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Hạn chót</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {selectedMemberTasks.map((task) => {
                      const project = projectMap.get(task.projectId);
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
                          <td className="py-3 pl-5 pr-3 max-w-[340px]">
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
                            onClick={
                              task.dossierPath ? (e) => e.stopPropagation() : undefined
                            }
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
                                    className="max-w-[130px] truncate text-blue-600 hover:underline"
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
                            <PriorityLabel priority={task.priority} />
                          </td>

                          <td
                            className="py-3 px-3 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canEditTasks ? (
                              <InlineStatusSelect
                                value={task.status}
                                onChange={(status) =>
                                  onChangeTaskStatus(task.id, status)
                                }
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
                                overdue
                                  ? 'font-semibold text-rose-700'
                                  : 'text-slate-700'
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
          </div>
        </section>
      )}
    </div>
  );
};
