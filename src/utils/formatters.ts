import { Priority, Project, Task, TaskStatus, WorkspaceData } from '../types';

export const TASK_STATUSES: TaskStatus[] = [
  'Cần làm',
  'Đang thực hiện',
  'Chờ duyệt',
  'Hoàn thành',
];

export const PRIORITIES: Priority[] = ['Cao', 'Trung bình', 'Thấp'];

export const MEMBER_COLORS = [
  '#1E40AF',
  '#0F766E',
  '#4338CA',
  '#B45309',
  '#334155',
  '#9F1239',
  '#0369A1',
  '#3F6212',
];

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftMonthISO(monthIso: string, deltaMonths: number): string {
  const base = /^\d{4}-\d{2}$/.test(monthIso) ? monthIso : getCurrentMonthISO();
  const [yStr, mStr] = base.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthVN(monthIso: string): string {
  if (!monthIso || monthIso === 'all') return 'Tất cả các tháng';
  const parts = monthIso.split('-');
  if (parts.length !== 2) return monthIso;
  return `Tháng ${Number(parts[1])}/${parts[0]}`;
}

export function matchesMonthFilter(task: Task, monthFilter: string): boolean {
  if (!monthFilter || monthFilter === 'all') return true;
  if (!task.dueDate) return false;
  return task.dueDate.startsWith(monthFilter);
}

const WEEK_KEY_REGEX = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/;

function toLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getWeekKeyFromDate(date: Date): string {
  const tmp = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = tmp.getDay() || 7; // Mon=1 .. Sun=7
  tmp.setDate(tmp.getDate() + 4 - dayNum); // Nearest Thursday decides ISO year
  const isoYear = tmp.getFullYear();
  const yearStart = new Date(isoYear, 0, 1);
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getCurrentWeekKey(): string {
  return getWeekKeyFromDate(new Date());
}

export function getWeekKeyFromDateISO(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return getCurrentWeekKey();
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return getWeekKeyFromDate(new Date(y, m - 1, d));
}

export function getWeekDateRange(weekKey: string): {
  startDate: string; // Monday YYYY-MM-DD
  endDate: string;   // Sunday YYYY-MM-DD
  isoYear: number;
  weekNumber: number;
} {
  const safeKey = WEEK_KEY_REGEX.test(weekKey) ? weekKey : getCurrentWeekKey();
  const match = safeKey.match(WEEK_KEY_REGEX)!;
  const isoYear = Number(match[1]);
  const weekNumber = Number(match[2]);

  // Jan 4 is always in ISO week 1
  const jan4 = new Date(isoYear, 0, 4);
  const jan4Day = jan4.getDay() || 7;
  const week1Monday = new Date(isoYear, 0, 4 - (jan4Day - 1));
  const monday = new Date(
    week1Monday.getFullYear(),
    week1Monday.getMonth(),
    week1Monday.getDate() + (weekNumber - 1) * 7
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6
  );

  return {
    startDate: toLocalISODate(monday),
    endDate: toLocalISODate(sunday),
    isoYear,
    weekNumber,
  };
}

export function shiftWeekKey(weekKey: string, deltaWeeks: number): string {
  const { startDate } = getWeekDateRange(weekKey);
  const [y, m, d] = startDate.split('-').map(Number);
  const shifted = new Date(y, m - 1, d + deltaWeeks * 7);
  return getWeekKeyFromDate(shifted);
}

export function formatShortDateVN(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

export function formatWeekRangeVN(weekKey: string): string {
  const { startDate, endDate } = getWeekDateRange(weekKey);
  const startYear = startDate.slice(0, 4);
  const endYear = endDate.slice(0, 4);
  if (startYear === endYear) {
    return `${formatShortDateVN(startDate)} – ${formatShortDateVN(endDate)}/${endYear}`;
  }
  return `${formatDateVN(startDate)} – ${formatDateVN(endDate)}`;
}

export function formatWeekLabelVN(weekKey: string): string {
  const { isoYear, weekNumber } = getWeekDateRange(weekKey);
  return `Tuần ${String(weekNumber).padStart(2, '0')}/${isoYear}`;
}

export function matchesWeekFilter(
  task: Task,
  weekKey: string,
  includeOverdueCarried = true
): boolean {
  if (!task.dueDate) return false;
  const { startDate, endDate } = getWeekDateRange(weekKey);
  if (task.dueDate >= startDate && task.dueDate <= endDate) {
    return true;
  }
  if (
    includeOverdueCarried &&
    task.status !== 'Hoàn thành' &&
    task.dueDate < startDate
  ) {
    return true;
  }
  return false;
}

export function isTaskCarriedOverForWeek(task: Task, weekKey: string): boolean {
  if (!task.dueDate || task.status === 'Hoàn thành') return false;
  const { startDate } = getWeekDateRange(weekKey);
  return task.dueDate < startDate;
}

export function buildGeneralPlanDocId(weekKey: string): string {
  return `general_${weekKey}`;
}

export function buildMemberPlanDocId(memberId: string, weekKey: string): string {
  return `member_${memberId}_${weekKey}`;
}

export function slugifyFilename(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'nhan-su';
}

export function formatDateVN(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatRelativeDateTimeVN(isoStr: string): string {
  if (!isoStr) return '';
  const time = new Date(isoStr).getTime();
  if (Number.isNaN(time)) return '';

  const diffMs = Date.now() - time;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;

  const d = new Date(time);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function isTaskOverdue(task: Task, referenceDate = getTodayISO()): boolean {
  if (task.status === 'Hoàn thành') return false;
  if (!task.dueDate) return false;
  return task.dueDate < referenceDate;
}

export function isDueSoon(task: Task, referenceDate = getTodayISO()): boolean {
  if (task.status === 'Hoàn thành' || !task.dueDate) return false;
  if (task.dueDate < referenceDate) return false;
  const today = new Date(`${referenceDate}T00:00:00`);
  const due = new Date(`${task.dueDate}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays <= 3;
}

export function getActivityTimestampMs(item: {
  updatedAt?: string;
  createdAt?: string;
}): number {
  const updatedMs = item.updatedAt ? Date.parse(item.updatedAt) : Number.NaN;
  const createdMs = item.createdAt ? Date.parse(item.createdAt) : Number.NaN;
  const validUpdated = Number.isFinite(updatedMs) ? updatedMs : 0;
  const validCreated = Number.isFinite(createdMs) ? createdMs : 0;
  return Math.max(validUpdated, validCreated);
}

export function isProjectOverdue(
  project: Project,
  tasks: Task[],
  referenceDate = getTodayISO()
): boolean {
  const projTasks = tasks.filter((t) => t.projectId === project.id);
  if (projTasks.some((t) => isTaskOverdue(t, referenceDate))) {
    return true;
  }
  if (!project.endDate || project.endDate >= referenceDate) {
    return false;
  }
  if (projTasks.length === 0) {
    return true;
  }
  return projTasks.some((t) => t.status !== 'Hoàn thành');
}

export function sortTasksOverdueAndRecency(
  tasks: Task[],
  referenceDate = getTodayISO()
): Task[] {
  return [...tasks].sort((a, b) => {
    const aTier =
      a.status === 'Hoàn thành'
        ? 2
        : isTaskOverdue(a, referenceDate)
        ? 0
        : 1;
    const bTier =
      b.status === 'Hoàn thành'
        ? 2
        : isTaskOverdue(b, referenceDate)
        ? 0
        : 1;
    if (aTier !== bTier) return aTier - bTier;

    const activityDiff = getActivityTimestampMs(b) - getActivityTimestampMs(a);
    if (activityDiff !== 0) return activityDiff;

    const dueDiff = (a.dueDate || '9999-12-31').localeCompare(
      b.dueDate || '9999-12-31'
    );
    if (dueDiff !== 0) return dueDiff;

    return a.title.localeCompare(b.title, 'vi');
  });
}

export function sortProjectsOverdueAndRecency(
  projects: Project[],
  tasks: Task[],
  referenceDate = getTodayISO()
): Project[] {
  const statsByProject = new Map<
    string,
    {
      overdueCount: number;
      total: number;
      completed: number;
      latestTaskActivity: number;
    }
  >();

  tasks.forEach((t) => {
    const cur = statsByProject.get(t.projectId) || {
      overdueCount: 0,
      total: 0,
      completed: 0,
      latestTaskActivity: 0,
    };
    cur.total += 1;
    if (t.status === 'Hoàn thành') cur.completed += 1;
    if (isTaskOverdue(t, referenceDate)) cur.overdueCount += 1;
    const act = getActivityTimestampMs(t);
    if (act > cur.latestTaskActivity) cur.latestTaskActivity = act;
    statsByProject.set(t.projectId, cur);
  });

  const getTierAndMeta = (proj: Project) => {
    const stat = statsByProject.get(proj.id) || {
      overdueCount: 0,
      total: 0,
      completed: 0,
      latestTaskActivity: 0,
    };
    const isCompleted = stat.total > 0 && stat.completed === stat.total;
    const pastDeadline =
      Boolean(proj.endDate) &&
      proj.endDate < referenceDate &&
      !isCompleted;
    const overdue = stat.overdueCount > 0 || pastDeadline;
    const tier = overdue ? 0 : isCompleted ? 2 : 1;
    const activity = Math.max(
      getActivityTimestampMs(proj),
      stat.latestTaskActivity
    );
    return { tier, overdueCount: stat.overdueCount, activity };
  };

  return [...projects].sort((a, b) => {
    const ma = getTierAndMeta(a);
    const mb = getTierAndMeta(b);
    if (ma.tier !== mb.tier) return ma.tier - mb.tier;

    const activityDiff = mb.activity - ma.activity;
    if (activityDiff !== 0) return activityDiff;

    if (ma.overdueCount !== mb.overdueCount) {
      return mb.overdueCount - ma.overdueCount;
    }

    const endDiff = (a.endDate || '9999-12-31').localeCompare(
      b.endDate || '9999-12-31'
    );
    if (endDiff !== 0) return endDiff;

    return a.name.localeCompare(b.name, 'vi');
  });
}

export function calculateProjectProgress(projectId: string, tasks: Task[]): {
  total: number;
  completed: number;
  percentage: number;
} {
  const projectTasks = tasks.filter((t) => t.projectId === projectId);
  const total = projectTasks.length;
  if (total === 0) {
    return { total: 0, completed: 0, percentage: 0 };
  }
  const completed = projectTasks.filter((t) => t.status === 'Hoàn thành').length;
  const percentage = Math.round((completed / total) * 100);
  return { total, completed, percentage };
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'NV';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const first = parts[0][0] || '';
  const last = parts[parts.length - 1][0] || '';
  return `${first}${last}`.toUpperCase();
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeCodeSegment(input: string, maxLen = 30): string {
  return (input || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

export function inferProjectCode(
  projectName: string,
  usedCodes: Set<string>
): string {
  const raw = (projectName || '').trim();
  let base = '';

  const hgMatch = raw.match(/hoàng\s*gia[-_\s]+([a-z0-9]{1,8})/i);
  const hyphenCodeMatch = raw.match(/\b([A-Z]{2,5}-\d{1,5})\b/);
  const shipTypeNumMatch = raw.match(/tàu\s+([a-zà-ỹ]+)\s+(\d{2,5})/i);

  if (hgMatch) {
    base = `HG-${hgMatch[1].toUpperCase()}`;
  } else if (hyphenCodeMatch) {
    base = hyphenCodeMatch[1].toUpperCase();
  } else if (shipTypeNumMatch) {
    const typeWord = shipTypeNumMatch[1]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'D')
      .toUpperCase();
    base = `T${typeWord[0] || 'T'}-${shipTypeNumMatch[2]}`;
  } else {
    const asciiWords = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'D')
      .replace(/[^A-Za-z0-9\s-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 0 &&
          !['THIET', 'KE', 'DU', 'AN', 'CONG', 'TRINH', 'VA'].includes(
            w.toUpperCase()
          )
      );

    if (asciiWords.length >= 2) {
      const letters = asciiWords
        .slice(0, 3)
        .map((w) => w[0].toUpperCase())
        .join('');
      const numWord = asciiWords.find((w) => /\d/.test(w));
      base = numWord ? `${letters}-${numWord.toUpperCase()}` : letters;
    }
  }

  base = normalizeCodeSegment(base, 24);
  if (!base || base.length < 2) {
    let seq = 1;
    while (seq < 999) {
      const candidate = `DA-${String(seq).padStart(2, '0')}`;
      if (!usedCodes.has(candidate)) {
        usedCodes.add(candidate);
        return candidate;
      }
      seq += 1;
    }
    base = 'DA';
  }

  if (!usedCodes.has(base)) {
    usedCodes.add(base);
    return base;
  }

  let suffix = 2;
  while (suffix < 999) {
    const candidate = `${base.slice(0, 24)}-${suffix}`;
    if (!usedCodes.has(candidate)) {
      usedCodes.add(candidate);
      return candidate;
    }
    suffix += 1;
  }
  const fallback = `${base.slice(0, 20)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  usedCodes.add(fallback);
  return fallback;
}

export function isTaskCodeMatchingProject(
  taskCode: string | undefined,
  projectCode: string | undefined
): boolean {
  const cleanTask = (taskCode || '').trim().toUpperCase();
  const cleanProj = normalizeCodeSegment(projectCode || '', 30);
  if (!cleanTask) return false;
  if (!cleanProj) return true;
  return cleanTask.startsWith(`${cleanProj}-`);
}

export function inferTaskCodePrefix(title: string): string {
  const lower = title.toLowerCase();
  if (
    lower.includes('đường hình') ||
    lower.includes('thân tàu') ||
    lower.includes('ổn định nguyên vẹn')
  ) {
    return 'TK-DH';
  }
  if (
    lower.includes('động lực') ||
    lower.includes('đường ống') ||
    lower.includes('buồng máy') ||
    lower.includes('chữa cháy') ||
    lower.includes('nước dằn')
  ) {
    return 'TK-MT';
  }
  if (
    lower.includes('tủ điện') ||
    lower.includes('hệ thống điện') ||
    lower.includes('chiếu sáng') ||
    lower.includes('tự động')
  ) {
    return 'TK-DL';
  }
  if (
    lower.includes('đăng kiểm') ||
    lower.includes('ngập khoang') ||
    lower.includes('ổn định tai nạn') ||
    lower.includes('hồ sơ trình duyệt')
  ) {
    return 'TK-DK';
  }
  if (
    lower.includes('kết cấu') ||
    lower.includes('đáy đôi') ||
    lower.includes('hàn vỏ') ||
    lower.includes('thử kín')
  ) {
    return 'TK-KC';
  }
  if (lower.includes('bố trí chung') || lower.includes('buồng lái')) {
    return 'TK-BC';
  }
  if (
    lower.includes('cfd') ||
    lower.includes('thủy động') ||
    lower.includes('lực cản')
  ) {
    return 'TK-TD';
  }
  return 'TK-CV';
}

export function inferLogicalTaskCode(
  title: string,
  usedCodes: Set<string>,
  projectCode?: string
): string {
  const cleanProjCode = normalizeCodeSegment(projectCode || '', 30);
  const prefix = cleanProjCode || inferTaskCodePrefix(title);
  let seq = 1;
  while (seq < 9999) {
    const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
    if (!usedCodes.has(candidate.toUpperCase())) {
      usedCodes.add(candidate.toUpperCase());
      return candidate;
    }
    seq += 1;
  }
  const fallback = `${prefix}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  usedCodes.add(fallback);
  return fallback;
}

export function formatProjectTaskCode(
  projectCode: string | undefined,
  templateCode: string | undefined,
  fallbackIndex = 1,
  usedCodes?: Set<string>
): string {
  const cleanProj = normalizeCodeSegment(projectCode || '', 26);
  const rawTpl = normalizeCodeSegment(templateCode || '', 16);
  const suffix = rawTpl || String(fallbackIndex).padStart(2, '0');

  let base = '';
  if (!cleanProj) {
    base = suffix.slice(0, 40);
  } else if (suffix.startsWith(`${cleanProj}-`)) {
    base = suffix.slice(0, 40);
  } else {
    base = `${cleanProj}-${suffix}`.slice(0, 40);
  }

  if (!usedCodes) return base;

  if (!usedCodes.has(base)) {
    usedCodes.add(base);
    return base;
  }

  let seq = 2;
  while (seq < 999) {
    const candidate = `${base.slice(0, 35)}-${seq}`;
    if (!usedCodes.has(candidate)) {
      usedCodes.add(candidate);
      return candidate;
    }
    seq += 1;
  }
  const fallback = `${base.slice(0, 34)}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  usedCodes.add(fallback);
  return fallback;
}

export function validateWorkspaceImport(raw: unknown): {
  valid: boolean;
  data?: WorkspaceData;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Tệp JSON không đúng định dạng đối tượng dữ liệu.' };
  }

  const candidate = raw as Partial<WorkspaceData>;
  if (
    !Array.isArray(candidate.members) ||
    !Array.isArray(candidate.projects) ||
    !Array.isArray(candidate.tasks)
  ) {
    return {
      valid: false,
      error: 'Tệp JSON phải chứa đầy đủ các mảng: members, projects và tasks.',
    };
  }

  const validMembers = candidate.members.every(
    (m) =>
      m &&
      typeof m.id === 'string' &&
      typeof m.name === 'string' &&
      typeof m.role === 'string' &&
      typeof m.email === 'string'
  );

  const validProjects = candidate.projects.every(
    (p) =>
      p &&
      typeof p.id === 'string' &&
      typeof p.name === 'string' &&
      typeof p.startDate === 'string' &&
      typeof p.endDate === 'string'
  );

  const validTasks = candidate.tasks.every(
    (t) =>
      t &&
      typeof t.id === 'string' &&
      typeof t.title === 'string' &&
      typeof t.projectId === 'string' &&
      TASK_STATUSES.includes(t.status) &&
      PRIORITIES.includes(t.priority)
  );

  if (!validMembers || !validProjects || !validTasks) {
    return {
      valid: false,
      error: 'Một số bản ghi trong tệp JSON thiếu trường bắt buộc hoặc có trạng thái không hợp lệ.',
    };
  }

  return {
    valid: true,
    data: {
      members: candidate.members.map((m, idx) => ({
        ...m,
        color: m.color || MEMBER_COLORS[idx % MEMBER_COLORS.length],
      })),
      projects: candidate.projects.map((p) => ({
        ...p,
        code: typeof p.code === 'string' ? normalizeCodeSegment(p.code, 30) : '',
        description: p.description || '',
        managerId: p.managerId || '',
      })),
      tasks: candidate.tasks.map((t) => ({
        ...t,
        taskCode: typeof t.taskCode === 'string' ? t.taskCode.trim().toUpperCase().slice(0, 40) : '',
        dossierCode: typeof t.dossierCode === 'string' ? t.dossierCode.trim().slice(0, 60) : '',
        dossierPath: typeof t.dossierPath === 'string' ? t.dossierPath.trim().slice(0, 500) : '',
        assigneeId: t.assigneeId || '',
        dueDate: t.dueDate || '',
        notes: t.notes || '',
      })),
    },
  };
}
