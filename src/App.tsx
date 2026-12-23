import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { SAMPLE_DATA } from './sampleData';
import { auth, withSecondaryAuth } from './firebase';
import {
  applyMasterTemplatesToProject,
  bootstrapMasterTemplatesIfEmpty,
  createMemberDoc,
  createProjectDoc,
  createTaskDoc,
  createTaskTemplateDoc,
  createUserProfileDoc,
  deleteMemberDoc,
  deleteProjectAndTasksDoc,
  deleteTaskDoc,
  deleteTaskTemplateDoc,
  deleteUserProfileDoc,
  getNotificationLastSeenAt,
  getOrBootstrapUserProfile,
  markNotificationsSeen,
  saveGeneralWeeklyPlanDoc,
  saveMemberWeeklyPlanDoc,
  seedSampleDataIfEmpty,
  subscribeMembers,
  subscribeProjects,
  subscribeTaskCatalog,
  subscribeTasks,
  subscribeUsers,
  subscribeWeeklyPlansForWeek,
  syncCatalogAndTaskCodes,
  updateMemberDoc,
  updateProjectDoc,
  updateTaskDoc,
  updateTaskStatusDoc,
  updateTaskTemplateDoc,
  updateUserProfileDoc,
  writeWorkspaceToFirestore,
  type CreateProjectTemplateOption,
} from './services/firestoreService';
import {
  ActivityNotification,
  AuthUser,
  Member,
  NavSection,
  Project,
  Task,
  TaskStatus,
  TaskTemplate,
  TaskViewMode,
  UserRole,
  WeeklyPlan,
} from './types';
import {
  getCurrentMonthISO,
  getCurrentWeekKey,
  getTodayISO,
  isTaskCodeMatchingProject,
  MEMBER_COLORS,
  sortProjectsOverdueAndRecency,
  sortTasksOverdueAndRecency,
  validateWorkspaceImport,
} from './utils/formatters';
import { AccountsView } from './components/AccountsView';
import { AuthGate, type AuthGateStatus } from './components/AuthGate';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { DashboardView } from './components/DashboardView';
import { GeneralPlanView } from './components/GeneralPlanView';
import {
  ApplyTemplatesModal,
  ConfirmModal,
  MemberModal,
  ProjectModal,
  ReviewPathModal,
  TaskModal,
  TaskTemplateModal,
} from './components/Modals';
import { PersonalPlanView } from './components/PersonalPlanView';
import { ProjectsView } from './components/ProjectsView';
import { ProjectWorkspaceView } from './components/ProjectWorkspaceView';
import { Sidebar } from './components/Sidebar';
import { TaskCatalogView } from './components/TaskCatalogView';
import { TasksWorkspace } from './components/TasksWorkspace';
import { TeamView } from './components/TeamView';
import { TopBar } from './components/TopBar';

interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    switch (code) {
      case 'auth/email-already-in-use':
        return 'Địa chỉ email này đã tồn tại trên Firebase Authentication.';
      case 'auth/invalid-email':
        return 'Địa chỉ email không đúng định dạng.';
      case 'auth/weak-password':
        return 'Mật khẩu quá yếu (tối thiểu 6 ký tự).';
      case 'auth/operation-not-allowed':
        return 'Chức năng Email/Mật khẩu chưa được bật trong Firebase Console.';
      case 'auth/too-many-requests':
        return 'Thao tác quá nhanh. Vui lòng đợi ít phút rồi thử lại.';
    }
  }

  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message);
      if (parsed?.error) {
        const raw = String(parsed.error);
        if (
          raw.includes('permission-denied') ||
          raw.includes('Missing or insufficient permissions')
        ) {
          return 'Bạn không có quyền thực hiện thao tác này hoặc dữ liệu chưa hợp lệ.';
        }
        return raw;
      }
    } catch {
      if (err.message) return err.message;
    }
  }
  return fallback;
}

export default function App() {
  // Auth state from Firebase Authentication + /users/{uid} profile
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthGateStatus | 'ready'>(
    'loading'
  );
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Real-time Firestore workspace state
  const [members, setMembers] = useState<Member[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskCatalog, setTaskCatalog] = useState<TaskTemplate[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const seededRef = useRef(false);
  const catalogSyncedRef = useRef(false);
  const masterBootstrappedRef = useRef(false);

  // Admin accounts list state
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Navigation & UI state
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [planWeekKey, setPlanWeekKey] = useState<string>(() => getCurrentWeekKey());
  const [planIncludeOverdue, setPlanIncludeOverdue] = useState(true);
  const [weeklyPlans, setWeeklyPlans] = useState<WeeklyPlan[]>([]);
  const [loadingWeeklyPlans, setLoadingWeeklyPlans] = useState(false);
  const [tasksInitialMemberFilter, setTasksInitialMemberFilter] =
    useState<string>('all');
  const [tasksInitialStatusFilter, setTasksInitialStatusFilter] =
    useState<string>('all');
  const [tasksInitialMonthFilter, setTasksInitialMonthFilter] =
    useState<string>(() => getCurrentMonthISO());
  const [tasksInitialViewMode, setTasksInitialViewMode] =
    useState<TaskViewMode>('kanban');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [notificationLastSeenAt, setNotificationLastSeenAt] = useState<string | null>(
    null
  );
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<
    string[]
  >([]);
  const [markingNotifications, setMarkingNotifications] = useState(false);

  // Modal states
  const [taskModalState, setTaskModalState] = useState<{
    open: boolean;
    task: Task | null;
    defaultProjectId?: string;
    defaultStatus?: TaskStatus;
    defaultTaskCode?: string;
    defaultDossierCode?: string;
    defaultTitle?: string;
    defaultNotes?: string;
  }>({ open: false, task: null });

  const [templateModalState, setTemplateModalState] = useState<{
    open: boolean;
    template: TaskTemplate | null;
    defaultProjectId?: string;
  }>({ open: false, template: null });

  const [applyTemplatesModalState, setApplyTemplatesModalState] = useState<{
    open: boolean;
    targetProject: Project | null;
  }>({ open: false, targetProject: null });

  const [projectModalState, setProjectModalState] = useState<{
    open: boolean;
    project: Project | null;
  }>({ open: false, project: null });

  const [reviewPathTask, setReviewPathTask] = useState<Task | null>(null);

  const [memberModalState, setMemberModalState] = useState<{
    open: boolean;
    member: Member | null;
  }>({ open: false, member: null });

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'primary';
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Xác nhận',
    tone: 'danger',
    onConfirm: () => {},
  });

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' = 'success') => {
      setToast({ id: Date.now(), type, text });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const resolveUserSession = useCallback(async (user: User | null) => {
    setFirebaseUser(user);
    if (!user) {
      seededRef.current = false;
      catalogSyncedRef.current = false;
      masterBootstrappedRef.current = false;
      setCurrentUser(null);
      setUsersList([]);
      setMembers([]);
      setProjects([]);
      setTasks([]);
      setTaskCatalog([]);
      setAuthStatus('signed_out');
      return;
    }

    if (!user.emailVerified) {
      setCurrentUser(null);
      setAuthStatus('unverified');
      return;
    }

    try {
      const profile = await getOrBootstrapUserProfile({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName,
      });

      if (!profile) {
        setCurrentUser(null);
        setAuthStatus('no_profile');
        return;
      }

      if (!profile.active) {
        setCurrentUser(null);
        setAuthStatus('locked');
        return;
      }

      setCurrentUser(profile);
      setAuthStatus('ready');
    } catch (err) {
      setFatalError(
        err instanceof Error ? err : new Error('Không thể tải hồ sơ người dùng.')
      );
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      resolveUserSession(user);
    });
    return () => unsubscribe();
  }, [resolveUserSession]);

  // Real-time Firestore subscriptions when authorized
  useEffect(() => {
    if (authStatus !== 'ready' || !currentUser) return;

    let cancelled = false;
    setLoadingWorkspace(true);

    const readyFlags = {
      members: false,
      projects: false,
      tasks: false,
      catalog: false,
    };
    const markLoaded = (key: keyof typeof readyFlags) => {
      readyFlags[key] = true;
      if (
        readyFlags.members &&
        readyFlags.projects &&
        readyFlags.tasks &&
        readyFlags.catalog
      ) {
        if (!cancelled) setLoadingWorkspace(false);
      }
    };

    if (currentUser.role === 'admin' && !seededRef.current) {
      seededRef.current = true;
      seedSampleDataIfEmpty(currentUser.id, currentUser.name).catch((err) => {
        if (!cancelled) {
          showToast(
            extractErrorMessage(err, 'Không thể khởi tạo dữ liệu mẫu.'),
            'error'
          );
        }
      });
    }

    try {
      const rawDismissed = window.localStorage.getItem(
        `hg_dismissed_notifs_${currentUser.id}`
      );
      setDismissedNotificationIds(rawDismissed ? JSON.parse(rawDismissed) : []);
    } catch {
      setDismissedNotificationIds([]);
    }

    getNotificationLastSeenAt(currentUser.id)
      .then((seenAt) => {
        if (!cancelled) {
          setNotificationLastSeenAt(seenAt);
        }
      })
      .catch(() => {
        // Fallback silently to profile.createdAt if preferences doc cannot be read
      });

    const unsubMembers = subscribeMembers(
      (list) => {
        if (!cancelled) {
          setMembers(list);
          markLoaded('members');
        }
      },
      (err) => !cancelled && setFatalError(err)
    );

    const unsubProjects = subscribeProjects(
      (list) => {
        if (!cancelled) {
          setProjects(list);
          markLoaded('projects');
        }
      },
      (err) => !cancelled && setFatalError(err)
    );

    const unsubTasks = subscribeTasks(
      (list) => {
        if (!cancelled) {
          setTasks(list);
          markLoaded('tasks');
        }
      },
      (err) => !cancelled && setFatalError(err)
    );

    const unsubCatalog = subscribeTaskCatalog(
      (list) => {
        if (!cancelled) {
          setTaskCatalog(list);
          markLoaded('catalog');
        }
      },
      (err) => !cancelled && setFatalError(err)
    );

    let unsubUsers: (() => void) | null = null;
    if (currentUser.role === 'admin') {
      setLoadingUsers(true);
      unsubUsers = subscribeUsers(
        (list) => {
          if (!cancelled) {
            setUsersList(list);
            setLoadingUsers(false);
          }
        },
        (err) => !cancelled && setFatalError(err)
      );
    }

    return () => {
      cancelled = true;
      unsubMembers();
      unsubProjects();
      unsubTasks();
      unsubCatalog();
      if (unsubUsers) unsubUsers();
    };
  }, [authStatus, currentUser, showToast]);

  // Real-time subscription scoped strictly to the selected week
  useEffect(() => {
    if (authStatus !== 'ready' || !currentUser) {
      setWeeklyPlans([]);
      return;
    }

    let cancelled = false;
    setLoadingWeeklyPlans(true);
    const unsub = subscribeWeeklyPlansForWeek(
      planWeekKey,
      (list) => {
        if (!cancelled) {
          setWeeklyPlans(list);
          setLoadingWeeklyPlans(false);
        }
      },
      (err) => {
        if (!cancelled) {
          setLoadingWeeklyPlans(false);
          showToast(
            extractErrorMessage(
              err,
              'Không thể tải ghi chú kế hoạch tuần từ hệ thống.'
            ),
            'error'
          );
        }
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authStatus, currentUser, planWeekKey, showToast]);

  const generalWeeklyPlan = useMemo(
    () => weeklyPlans.find((p) => p.scope === 'general'),
    [weeklyPlans]
  );

  const weeklyPlansByMemberId = useMemo(() => {
    const map = new Map<string, WeeklyPlan>();
    weeklyPlans.forEach((p) => {
      if (p.scope === 'member' && p.memberId) {
        map.set(p.memberId, p);
      }
    });
    return map;
  }, [weeklyPlans]);

  const masterTemplates = useMemo(
    () =>
      taskCatalog
        .filter((c) => !c.projectId || c.projectId.trim() === '')
        .sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true })),
    [taskCatalog]
  );

  const projectCatalogTemplates = useMemo(
    () =>
      taskCatalog.filter((c) => Boolean(c.projectId && c.projectId.trim() !== '')),
    [taskCatalog]
  );

  // Automatically normalize project codes, project-prefixed task IDs, and bootstrap default master templates for Admins
  useEffect(() => {
    if (
      authStatus !== 'ready' ||
      !currentUser ||
      currentUser.role !== 'admin' ||
      loadingWorkspace
    ) {
      return;
    }

    if (!masterBootstrappedRef.current && masterTemplates.length === 0) {
      masterBootstrappedRef.current = true;
      bootstrapMasterTemplatesIfEmpty(currentUser.id).catch(() => {});
    }

    if (catalogSyncedRef.current) {
      return;
    }

    const projCodeMap = new Map<string, string>();
    projects.forEach((p) => {
      if (p.code?.trim()) projCodeMap.set(p.id, p.code.trim().toUpperCase());
    });

    const missingProjCodes = projects.filter((p) => !p.code?.trim()).length;
    const mismatchTasks = tasks.filter(
      (t) => !isTaskCodeMatchingProject(t.taskCode, projCodeMap.get(t.projectId))
    ).length;
    const mismatchCatalog = projectCatalogTemplates.filter(
      (c) =>
        !projCodeMap.has(c.projectId || '') ||
        !isTaskCodeMatchingProject(c.code, projCodeMap.get(c.projectId || ''))
    ).length;

    if (
      missingProjCodes === 0 &&
      mismatchTasks === 0 &&
      mismatchCatalog === 0 &&
      projectCatalogTemplates.length > 0
    ) {
      catalogSyncedRef.current = true;
      return;
    }

    catalogSyncedRef.current = true;
    syncCatalogAndTaskCodes(currentUser.id, projects, tasks)
      .then(({ updatedProjects, updatedTasks, updatedCatalog }) => {
        if (updatedProjects > 0 || updatedTasks > 0 || updatedCatalog > 0) {
          showToast(
            `Đã đồng bộ mã theo dự án (${updatedProjects} dự án, ${updatedTasks} công việc, ${updatedCatalog} danh mục).`
          );
        }
      })
      .catch((err) => {
        catalogSyncedRef.current = false;
        showToast(
          extractErrorMessage(
            err,
            'Không thể tự động chuẩn hóa mã công việc theo dự án.'
          ),
          'error'
        );
      });
  }, [
    authStatus,
    currentUser,
    loadingWorkspace,
    projects,
    tasks,
    masterTemplates,
    projectCatalogTemplates,
    showToast,
  ]);

  const sortedProjects = useMemo(
    () => sortProjectsOverdueAndRecency(projects, tasks),
    [projects, tasks]
  );

  const sortedTasks = useMemo(
    () => sortTasksOverdueAndRecency(tasks),
    [tasks]
  );

  const selectedProject = useMemo(
    () =>
      selectedProjectId
        ? projects.find((p) => p.id === selectedProjectId) || null
        : null,
    [projects, selectedProjectId]
  );

  const activityNotifications = useMemo((): ActivityNotification[] => {
    if (!currentUser) return [];

    const baselineIso = notificationLastSeenAt || currentUser.createdAt;
    const baselineMs = baselineIso ? new Date(baselineIso).getTime() : 0;
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const dismissedSet = new Set(dismissedNotificationIds);

    const userMap = new Map<string, string>();
    usersList.forEach((u) => userMap.set(u.id, u.name));

    const projectMap = new Map<string, Project>();
    projects.forEach((p) => projectMap.set(p.id, p));

    const items: ActivityNotification[] = [];

    projects.forEach((proj) => {
      if (!proj.createdBy || proj.createdBy === currentUser.id) return;
      if (!proj.createdAt) return;
      const createdMs = new Date(proj.createdAt).getTime();
      if (Number.isNaN(createdMs)) return;

      const notifId = `proj:${proj.id}`;
      const unread = createdMs > baselineMs && !dismissedSet.has(notifId);
      if (!unread && createdMs < thirtyDaysAgoMs) return;

      const actorName =
        proj.createdByName ||
        userMap.get(proj.createdBy) ||
        'Thành viên khác';

      items.push({
        id: notifId,
        kind: 'project',
        targetId: proj.id,
        projectId: proj.id,
        title: proj.name,
        subtitle: `Hạn dự án: ${proj.endDate || 'Chưa đặt'}`,
        actorName,
        createdAt: proj.createdAt,
        unread,
      });
    });

    tasks.forEach((task) => {
      if (!task.createdBy || task.createdBy === currentUser.id) return;
      if (!task.createdAt) return;
      const createdMs = new Date(task.createdAt).getTime();
      if (Number.isNaN(createdMs)) return;

      const notifId = `task:${task.id}`;
      const unread = createdMs > baselineMs && !dismissedSet.has(notifId);
      if (!unread && createdMs < thirtyDaysAgoMs) return;

      const actorName =
        task.createdByName ||
        userMap.get(task.createdBy) ||
        'Thành viên khác';
      const parentProj = projectMap.get(task.projectId);

      items.push({
        id: notifId,
        kind: 'task',
        targetId: task.id,
        projectId: task.projectId,
        title: task.title,
        subtitle: parentProj ? `Dự án: ${parentProj.name}` : 'Công việc mới',
        actorName,
        createdAt: task.createdAt,
        unread,
      });
    });

    return items
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, 25);
  }, [
    currentUser,
    notificationLastSeenAt,
    dismissedNotificationIds,
    usersList,
    projects,
    tasks,
  ]);

  if (fatalError) {
    throw fatalError;
  }

  const handleReloadVerification = async () => {
    const user = auth.currentUser;
    if (!user) return;
    await user.reload();
    await user.getIdToken(true);
    if (!user.emailVerified) {
      throw new Error(
        'Email vẫn chưa được xác nhận. Vui lòng bấm vào liên kết trong hộp thư của bạn rồi thử lại.'
      );
    }
    await resolveUserSession(user);
  };

  const handleResendVerification = async () => {
    const user = auth.currentUser;
    if (!user) return;
    await sendEmailVerification(user);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveSection('overview');
    setSelectedProjectId(null);
    setChangePasswordOpen(false);
  };

  if (authStatus !== 'ready' || !currentUser) {
    return (
      <AuthGate
        status={authStatus === 'ready' ? 'loading' : authStatus}
        firebaseEmail={firebaseUser?.email}
        onReloadVerification={handleReloadVerification}
        onResendVerification={handleResendVerification}
        onSignOut={handleSignOut}
      />
    );
  }

  const isAdmin = currentUser.role === 'admin';
  const canEditWork =
    currentUser.role === 'admin' || currentUser.role === 'member';

  // Navigation
  const handleNavigate = (
    section: NavSection,
    projectId: string | null = null
  ) => {
    if (section === 'accounts' && !isAdmin) return;
    if (section === 'catalog' && !canEditWork) return;
    setActiveSection(section);
    setSelectedProjectId(projectId);
    if (section !== 'tasks') {
      setTasksInitialMemberFilter('all');
      setTasksInitialStatusFilter('all');
      setTasksInitialMonthFilter(getCurrentMonthISO());
      setTasksInitialViewMode('kanban');
    }
  };

  const handleOpenProject = (projectId: string) => {
    setActiveSection('projects');
    setSelectedProjectId(projectId);
  };

  const handleOpenProjects = () => {
    setActiveSection('projects');
    setSelectedProjectId(null);
  };

  const handleOpenTeam = () => {
    setActiveSection('team');
    setSelectedProjectId(null);
  };

  const handleOpenTasks = (
    statusFilter = 'all',
    monthFilter = getCurrentMonthISO()
  ) => {
    setTasksInitialMemberFilter('all');
    setTasksInitialStatusFilter(statusFilter);
    setTasksInitialMonthFilter(monthFilter);
    setTasksInitialViewMode('matrix');
    setSelectedProjectId(null);
    setActiveSection('tasks');
  };

  const handleJumpToTasksWithMember = (
    memberId: string,
    monthFilter = getCurrentMonthISO()
  ) => {
    setTasksInitialMemberFilter(memberId);
    setTasksInitialStatusFilter('all');
    setTasksInitialMonthFilter(monthFilter);
    setTasksInitialViewMode('matrix');
    setSelectedProjectId(null);
    setActiveSection('tasks');
  };

  const handlePrimaryAction = () => {
    if (!canEditWork) return;
    if (activeSection === 'catalog') {
      setTemplateModalState({
        open: true,
        template: null,
        defaultProjectId: isAdmin ? '' : projects[0]?.id || '',
      });
    } else if (activeSection === 'projects' && !selectedProjectId) {
      setProjectModalState({ open: true, project: null });
    } else if (activeSection === 'team' && isAdmin) {
      setMemberModalState({ open: true, member: null });
    } else {
      setTaskModalState({
        open: true,
        task: null,
        defaultProjectId: selectedProjectId || undefined,
      });
    }
  };

  /* ------------------------------- Task CRUD ------------------------------- */
  const handleChangeTaskStatus = async (
    taskId: string,
    nextStatus: TaskStatus
  ) => {
    if (!canEditWork) return;
    const targetTask = tasks.find((t) => t.id === taskId);
    if (
      nextStatus === 'Chờ duyệt' &&
      targetTask &&
      targetTask.status !== 'Chờ duyệt' &&
      !targetTask.dossierPath?.trim()
    ) {
      setReviewPathTask(targetTask);
      return;
    }
    try {
      await updateTaskStatusDoc(taskId, nextStatus);
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể cập nhật trạng thái công việc.'),
        'error'
      );
    }
  };

  const handleSaveGeneralPlan = async (draft: {
    focus: string;
    goals: string;
    blockers: string;
  }) => {
    if (!isAdmin) return;
    try {
      await saveGeneralWeeklyPlanDoc({
        weekKey: planWeekKey,
        focus: draft.focus,
        goals: draft.goals,
        blockers: draft.blockers,
        updatedBy: currentUser.id,
        updatedByName: currentUser.name,
      });
      showToast('Đã lưu kế hoạch chung tuần.');
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể lưu kế hoạch chung tuần.'),
        'error'
      );
    }
  };

  const handleSaveMemberPlan = async (
    member: Member,
    draft: { focus: string; goals: string; blockers: string }
  ) => {
    const isSelf =
      currentUser.role === 'member' &&
      member.email.trim().toLowerCase() === currentUser.email.trim().toLowerCase();
    if (!isAdmin && !isSelf) return;
    try {
      await saveMemberWeeklyPlanDoc({
        weekKey: planWeekKey,
        memberId: member.id,
        ownerEmail: member.email.trim().toLowerCase(),
        focus: draft.focus,
        goals: draft.goals,
        blockers: draft.blockers,
        updatedBy: currentUser.id,
        updatedByName: currentUser.name,
      });
      showToast(`Đã lưu ghi chú kế hoạch tuần cho ${member.name}.`);
    } catch (err) {
      showToast(
        extractErrorMessage(
          err,
          `Không thể lưu kế hoạch tuần cho ${member.name}.`
        ),
        'error'
      );
    }
  };

  const handleSaveTask = async (
    payload: Omit<Task, 'id'>,
    existingId?: string
  ) => {
    if (!canEditWork) return;
    try {
      if (existingId) {
        await updateTaskDoc(existingId, payload);
        showToast('Đã cập nhật thông tin công việc.');
      } else {
        await createTaskDoc(currentUser.id, payload, currentUser.name);
        showToast('Đã tạo công việc mới.');
      }
      setTaskModalState({ open: false, task: null });
    } catch (err) {
      showToast(extractErrorMessage(err, 'Không thể lưu công việc.'), 'error');
    }
  };

  const handleRequestDeleteTask = (task: Task) => {
    if (!canEditWork) return;
    setTaskModalState({ open: false, task: null });
    setConfirmState({
      open: true,
      title: 'Xóa công việc này?',
      description: `Bạn có chắc muốn xóa công việc "${task.title}"? Hành động này không thể hoàn tác.`,
      confirmLabel: 'Xóa công việc',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteTaskDoc(task.id);
          setConfirmState((s) => ({ ...s, open: false }));
          showToast('Đã xóa công việc.');
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(
            extractErrorMessage(err, 'Không thể xóa công việc.'),
            'error'
          );
        }
      },
    });
  };

  /* --------------------------- Task Catalog CRUD --------------------------- */
  const handleSaveTaskTemplate = async (
    payload: Omit<TaskTemplate, 'id' | 'createdAt'>,
    existingId?: string
  ) => {
    if (!canEditWork) return;
    if (!isAdmin && !payload.projectId) return;
    try {
      if (existingId) {
        await updateTaskTemplateDoc(existingId, payload);
        showToast(`Đã cập nhật mã công việc ${payload.code}.`);
      } else {
        await createTaskTemplateDoc(currentUser.id, payload);
        showToast(`Đã thêm mã công việc ${payload.code} vào danh mục.`);
      }
      setTemplateModalState({ open: false, template: null });
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể lưu mã công việc vào danh mục.'),
        'error'
      );
    }
  };

  const handleRequestDeleteTaskTemplate = (template: TaskTemplate) => {
    if (!canEditWork) return;
    if (!isAdmin && !template.projectId) return;
    setConfirmState({
      open: true,
      title: 'Xóa mã công việc khỏi danh mục?',
      description: `Bạn có chắc muốn xóa mã "${template.code} — ${template.title}" khỏi danh mục? Các công việc đã giao trước đó vẫn được giữ nguyên.`,
      confirmLabel: 'Xóa khỏi danh mục',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteTaskTemplateDoc(template.id);
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(`Đã xóa mã công việc ${template.code}.`);
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(
            extractErrorMessage(err, 'Không thể xóa mã công việc.'),
            'error'
          );
        }
      },
    });
  };

  const handleBootstrapMasterDefaults = async () => {
    if (!isAdmin) return;
    try {
      const count = await bootstrapMasterTemplatesIfEmpty(currentUser.id);
      if (count > 0) {
        showToast(`Đã nạp thành công ${count} công việc mẫu đóng tàu chuẩn.`);
      } else {
        showToast('Danh mục công việc mẫu dùng chung đã có dữ liệu.');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Không thể nạp dữ liệu mẫu.'), 'error');
    }
  };

  const handleApplyTemplatesToExistingProject = async (
    project: Project,
    selectedTemplates: CreateProjectTemplateOption[],
    createInitialTasks: boolean
  ) => {
    if (!canEditWork) return;
    try {
      const existingProjTemplates = projectCatalogTemplates.filter(
        (t) => t.projectId === project.id
      );
      const existingProjTasks = tasks.filter((t) => t.projectId === project.id);
      const count = await applyMasterTemplatesToProject(
        currentUser.id,
        project,
        selectedTemplates,
        existingProjTemplates,
        existingProjTasks,
        createInitialTasks,
        currentUser.name
      );
      showToast(
        `Đã gán ${count} công việc mẫu vào dự án [${project.code || project.name}]${
          createInitialTasks ? ' và tạo đầu việc tương ứng' : ''
        }.`
      );
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể gán công việc mẫu vào dự án.'),
        'error'
      );
    }
  };

  const handleBackfillTaskCodes = async () => {
    if (!isAdmin) return;
    try {
      const { updatedProjects, updatedTasks, updatedCatalog } =
        await syncCatalogAndTaskCodes(currentUser.id, projects, tasks);
      if (updatedProjects > 0 || updatedTasks > 0 || updatedCatalog > 0) {
        showToast(
          `Đã chuẩn hóa theo dự án: ${updatedProjects} dự án, ${updatedTasks} công việc, ${updatedCatalog} danh mục.`
        );
      } else {
        showToast('Toàn bộ dự án và công việc đều đã chuẩn mã theo dự án.');
      }
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể chuẩn hóa mã theo dự án.'),
        'error'
      );
    }
  };

  const handleAssignFromTemplate = (template: TaskTemplate) => {
    setTaskModalState({
      open: true,
      task: null,
      defaultProjectId: template.projectId || undefined,
      defaultTaskCode: template.code,
      defaultDossierCode: template.dossierCode,
      defaultTitle: template.title,
      defaultNotes: template.notes,
    });
  };

  /* ------------------------------ Project CRUD ----------------------------- */
  const handleSaveProject = async (
    payload: Omit<Project, 'id'>,
    existingId?: string,
    templateOptions?: {
      templates: CreateProjectTemplateOption[];
      createInitialTasks: boolean;
    }
  ) => {
    if (!canEditWork) return;
    try {
      if (existingId) {
        await updateProjectDoc(existingId, payload);
        showToast('Đã cập nhật thông tin dự án.');
      } else {
        await createProjectDoc(
          currentUser.id,
          payload,
          currentUser.name,
          templateOptions
        );
        const tplCount = templateOptions?.templates?.length || 0;
        if (tplCount > 0) {
          showToast(
            `Đã tạo dự án [${payload.code}] với ${tplCount} đầu việc mẫu theo mã dự án.`
          );
        } else {
          showToast('Đã tạo dự án mới.');
        }
      }
      setProjectModalState({ open: false, project: null });
    } catch (err) {
      showToast(extractErrorMessage(err, 'Không thể lưu dự án.'), 'error');
    }
  };

  const handleRequestDeleteProject = (project: Project) => {
    if (!isAdmin) return;
    const projectTaskIds = tasks
      .filter((t) => t.projectId === project.id)
      .map((t) => t.id);
    const taskCount = projectTaskIds.length;

    setConfirmState({
      open: true,
      title: 'Xóa dự án?',
      description:
        taskCount > 0
          ? `Dự án "${project.name}" hiện đang có ${taskCount} công việc liên quan. Khi xóa dự án, toàn bộ ${taskCount} công việc này cũng sẽ bị xóa.`
          : `Bạn có chắc muốn xóa dự án "${project.name}"?`,
      confirmLabel: 'Xóa dự án',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteProjectAndTasksDoc(project.id, projectTaskIds);
          if (selectedProjectId === project.id) {
            setSelectedProjectId(null);
          }
          setConfirmState((s) => ({ ...s, open: false }));
          showToast('Đã xóa dự án và các công việc liên quan.');
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(extractErrorMessage(err, 'Không thể xóa dự án.'), 'error');
        }
      },
    });
  };

  /* ------------------------------ Member CRUD ------------------------------ */
  const handleSaveMember = async (
    payload: Omit<Member, 'id'>,
    existingId?: string
  ) => {
    if (!isAdmin) return;
    try {
      if (existingId) {
        await updateMemberDoc(existingId, payload);
        showToast('Đã cập nhật hồ sơ nhân sự.');
      } else {
        await createMemberDoc(currentUser.id, payload);
        showToast('Đã thêm nhân sự mới.');
      }
      setMemberModalState({ open: false, member: null });
    } catch (err) {
      showToast(
        extractErrorMessage(err, 'Không thể lưu thông tin nhân sự.'),
        'error'
      );
    }
  };

  const handleRequestDeleteMember = (member: Member) => {
    if (!isAdmin) return;
    const assignedCount = tasks.filter((t) => t.assigneeId === member.id).length;

    setConfirmState({
      open: true,
      title: 'Xóa nhân sự khỏi danh sách?',
      description:
        assignedCount > 0
          ? `${member.name} đang phụ trách ${assignedCount} công việc. Nếu xóa, các công việc này sẽ chuyển về trạng thái "Chưa phân công".`
          : `Bạn có chắc muốn xóa "${member.name}" khỏi danh sách nhân sự?`,
      confirmLabel: 'Xóa nhân sự',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteMemberDoc(member.id);
          setConfirmState((s) => ({ ...s, open: false }));
          showToast('Đã xóa nhân sự khỏi danh sách.');
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(
            extractErrorMessage(err, 'Không thể xóa nhân sự.'),
            'error'
          );
        }
      },
    });
  };

  /* --------------------------- Admin Accounts CRUD ------------------------- */
  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    role: UserRole;
    password: string;
    syncToTeam: boolean;
    jobTitle: string;
  }) => {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanName = payload.name.trim();
    try {
      const uid = await withSecondaryAuth(async (secAuth) => {
        const cred = await createUserWithEmailAndPassword(
          secAuth,
          cleanEmail,
          payload.password
        );
        await updateProfile(cred.user, { displayName: cleanName }).catch(
          () => {}
        );
        await sendEmailVerification(cred.user);
        return cred.user.uid;
      });

      await createUserProfileDoc({
        uid,
        name: cleanName,
        email: cleanEmail,
        role: payload.role,
      });

      if (payload.syncToTeam) {
        const alreadyInTeam = members.some(
          (m) => m.email.toLowerCase() === cleanEmail
        );
        if (!alreadyInTeam) {
          const defaultTitle =
            payload.role === 'admin'
              ? 'Quản lý Dự án Thiết kế'
              : payload.role === 'member'
                ? 'Kỹ sư Thiết kế Tàu thủy'
                : 'Cộng tác viên / Giám sát';
          await createMemberDoc(currentUser.id, {
            name: cleanName,
            role: payload.jobTitle || defaultTitle,
            email: cleanEmail,
            color: MEMBER_COLORS[members.length % MEMBER_COLORS.length],
          });
        }
      }

      showToast(
        `Đã tạo tài khoản ${cleanEmail} và gửi email xác nhận kích hoạt.`
      );
    } catch (err) {
      throw new Error(
        extractErrorMessage(err, 'Không thể tạo tài khoản người dùng mới.')
      );
    }
  };

  const handleUpdateUser = async (
    userId: string,
    payload: {
      name: string;
      role: UserRole;
      active: boolean;
    }
  ) => {
    try {
      await updateUserProfileDoc(userId, payload);
      showToast('Đã cập nhật thông tin tài khoản.');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Không thể cập nhật tài khoản.');
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleSendUserPasswordReset = async (targetUser: AuthUser) => {
    try {
      await sendPasswordResetEmail(auth, targetUser.email);
      showToast(
        `Đã gửi email đặt lại và kích hoạt mật khẩu mới tới ${targetUser.email}.`
      );
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        'Không thể gửi email đặt lại mật khẩu.'
      );
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const handleRequestDeleteUser = (targetUser: AuthUser) => {
    setConfirmState({
      open: true,
      title: 'Thu hồi quyền & Xóa hồ sơ tài khoản?',
      description: `Bạn có chắc muốn xóa tài khoản "${targetUser.name}" (${targetUser.email})? Người này sẽ bị thu hồi quyền truy cập hệ thống ngay lập tức.`,
      confirmLabel: 'Xóa tài khoản',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteUserProfileDoc(targetUser.id);
          setConfirmState((s) => ({ ...s, open: false }));
          showToast('Đã thu hồi quyền và xóa hồ sơ tài khoản.');
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(
            extractErrorMessage(err, 'Không thể xóa tài khoản.'),
            'error'
          );
        }
      },
    });
  };

  /* ------------------------ JSON Export / Import / Reset ------------------- */
  const handleExportJson = () => {
    const payload = { members, projects, tasks };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hoanggia-thiet-ke-tau-thuy-${getTodayISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Đã xuất tệp sao lưu JSON thành công.');
  };

  const handleImportJson = async (file: File) => {
    if (!isAdmin) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = validateWorkspaceImport(parsed);
      if (!result.valid || !result.data) {
        showToast(result.error || 'Tệp JSON không hợp lệ.', 'error');
        return;
      }
      await writeWorkspaceToFirestore(
        currentUser.id,
        result.data,
        true,
        currentUser.name
      );
      setSelectedProjectId(null);
      showToast(
        `Đã nhập và đồng bộ ${result.data.projects.length} dự án, ${result.data.tasks.length} công việc.`
      );
    } catch (err) {
      showToast(
        extractErrorMessage(
          err,
          'Không thể đọc hoặc nhập tệp JSON. Vui lòng kiểm tra định dạng tệp.'
        ),
        'error'
      );
    }
  };

  const handleRequestResetSample = () => {
    if (!isAdmin) return;
    setConfirmState({
      open: true,
      title: 'Khôi phục dữ liệu mẫu ban đầu?',
      description:
        'Thao tác này sẽ thay thế toàn bộ dự án, công việc và nhân sự hiện tại trên hệ thống bằng bộ dữ liệu mẫu thiết kế tàu thủy của Công ty Hoàng Gia.',
      confirmLabel: 'Khôi phục dữ liệu mẫu',
      tone: 'primary',
      onConfirm: async () => {
        try {
          await writeWorkspaceToFirestore(
            currentUser.id,
            SAMPLE_DATA,
            true,
            currentUser.name
          );
          setSelectedProjectId(null);
          setConfirmState((s) => ({ ...s, open: false }));
          showToast('Đã khôi phục dữ liệu mẫu cho toàn hệ thống.');
        } catch (err) {
          setConfirmState((s) => ({ ...s, open: false }));
          showToast(
            extractErrorMessage(err, 'Không thể khôi phục dữ liệu mẫu.'),
            'error'
          );
        }
      },
    });
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        currentUser={currentUser}
        activeSection={activeSection}
        selectedProjectId={selectedProjectId}
        projects={sortedProjects}
        tasks={sortedTasks}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={handleNavigate}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onRequestReset={handleRequestResetSample}
        onOpenChangePassword={() => setChangePasswordOpen(true)}
        onLogout={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          userRole={currentUser.role}
          activeSection={activeSection}
          selectedProject={selectedProject}
          notifications={activityNotifications}
          notificationLastSeenAt={notificationLastSeenAt}
          markingNotifications={markingNotifications}
          onSelectNotification={(item) => {
            if (item.unread) {
              setDismissedNotificationIds((prev) => {
                if (prev.includes(item.id)) return prev;
                const next = [...prev, item.id];
                try {
                  window.localStorage.setItem(
                    `hg_dismissed_notifs_${currentUser.id}`,
                    JSON.stringify(next)
                  );
                } catch {
                  // Ignore storage quota errors
                }
                return next;
              });
            }

            if (item.kind === 'project') {
              handleOpenProject(item.projectId);
            } else {
              const targetTask = tasks.find((t) => t.id === item.targetId);
              if (targetTask) {
                setTaskModalState({ open: true, task: targetTask });
              } else {
                handleOpenProject(item.projectId);
              }
            }
          }}
          onMarkAllNotificationsRead={async () => {
            if (markingNotifications) return;
            setMarkingNotifications(true);
            try {
              const seenIso = await markNotificationsSeen(currentUser.id);
              setNotificationLastSeenAt(seenIso);
              setDismissedNotificationIds([]);
              try {
                window.localStorage.removeItem(
                  `hg_dismissed_notifs_${currentUser.id}`
                );
              } catch {
                // Ignore storage errors
              }
            } catch (err) {
              showToast(
                extractErrorMessage(
                  err,
                  'Không thể cập nhật trạng thái đã đọc thông báo.'
                ),
                'error'
              );
            } finally {
              setMarkingNotifications(false);
            }
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={handleNavigate}
          onPrimaryAction={handlePrimaryAction}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1360px]">
            {loadingWorkspace && (
              <div className="mb-4 text-xs text-slate-500">
                Đang đồng bộ dữ liệu thời gian thực...
              </div>
            )}

            {activeSection === 'overview' && (
              <DashboardView
                projects={sortedProjects}
                members={members}
                tasks={sortedTasks}
                readOnly={!canEditWork}
                onChangeTaskStatus={handleChangeTaskStatus}
                onEditTask={(task) => setTaskModalState({ open: true, task })}
                onCreateTask={() => setTaskModalState({ open: true, task: null })}
                onOpenProject={handleOpenProject}
                onOpenProjects={handleOpenProjects}
                onOpenTeam={handleOpenTeam}
                onOpenTasks={handleOpenTasks}
                onJumpToTasksWithMember={handleJumpToTasksWithMember}
                onExportNotify={showToast}
              />
            )}

            {activeSection === 'general-plan' && (
              <GeneralPlanView
                weekKey={planWeekKey}
                onChangeWeek={setPlanWeekKey}
                includeOverdueCarried={planIncludeOverdue}
                onToggleOverdueCarried={() =>
                  setPlanIncludeOverdue((prev) => !prev)
                }
                generalPlan={generalWeeklyPlan}
                loadingPlans={loadingWeeklyPlans}
                projects={sortedProjects}
                members={members}
                tasks={sortedTasks}
                canEditPlan={isAdmin}
                canEditTasks={canEditWork}
                onSaveGeneralPlan={handleSaveGeneralPlan}
                onChangeTaskStatus={handleChangeTaskStatus}
                onEditTask={(task) => setTaskModalState({ open: true, task })}
                onCreateTask={() => setTaskModalState({ open: true, task: null })}
                onOpenProject={handleOpenProject}
                onExportNotify={showToast}
              />
            )}

            {activeSection === 'personal-plan' && (
              <PersonalPlanView
                currentUser={currentUser}
                weekKey={planWeekKey}
                onChangeWeek={setPlanWeekKey}
                includeOverdueCarried={planIncludeOverdue}
                onToggleOverdueCarried={() =>
                  setPlanIncludeOverdue((prev) => !prev)
                }
                plansByMemberId={weeklyPlansByMemberId}
                loadingPlans={loadingWeeklyPlans}
                projects={sortedProjects}
                members={members}
                tasks={sortedTasks}
                canEditTasks={canEditWork}
                onSaveMemberPlan={handleSaveMemberPlan}
                onChangeTaskStatus={handleChangeTaskStatus}
                onEditTask={(task) => setTaskModalState({ open: true, task })}
                onOpenProject={handleOpenProject}
                onExportNotify={showToast}
              />
            )}

            {activeSection === 'tasks' && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Quản lý công việc
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Lọc công việc theo tháng, chuyển đổi Kanban hoặc Ma trận theo Dự án / Nhân sự và xuất kế hoạch PDF.
                  </p>
                </div>

                <TasksWorkspace
                  key={`global-tasks-${tasksInitialMemberFilter}-${tasksInitialStatusFilter}-${tasksInitialMonthFilter}-${tasksInitialViewMode}`}
                  tasks={sortedTasks}
                  projects={sortedProjects}
                  members={members}
                  initialAssigneeFilter={tasksInitialMemberFilter}
                  initialStatusFilter={tasksInitialStatusFilter}
                  initialMonthFilter={tasksInitialMonthFilter}
                  initialViewMode={tasksInitialViewMode}
                  readOnly={!canEditWork}
                  onChangeTaskStatus={handleChangeTaskStatus}
                  onEditTask={(task) => setTaskModalState({ open: true, task })}
                  onCreateTask={(defaults) =>
                    setTaskModalState({
                      open: true,
                      task: null,
                      defaultProjectId: defaults?.projectId,
                      defaultStatus: defaults?.status,
                    })
                  }
                  onOpenProject={handleOpenProject}
                  onExportNotify={showToast}
                />
              </div>
            )}

            {activeSection === 'projects' && !selectedProject && (
              <ProjectsView
                projects={sortedProjects}
                members={members}
                tasks={sortedTasks}
                canEdit={canEditWork}
                canDelete={isAdmin}
                onCreateProject={() =>
                  setProjectModalState({ open: true, project: null })
                }
                onEditProject={(project) =>
                  setProjectModalState({ open: true, project })
                }
                onDeleteProject={handleRequestDeleteProject}
                onOpenProject={handleOpenProject}
              />
            )}

            {activeSection === 'projects' && selectedProject && (
              <ProjectWorkspaceView
                project={selectedProject}
                projects={sortedProjects}
                members={members}
                tasks={sortedTasks}
                canEdit={canEditWork}
                canDelete={isAdmin}
                onBack={() => setSelectedProjectId(null)}
                onEditProject={(project) =>
                  setProjectModalState({ open: true, project })
                }
                onDeleteProject={handleRequestDeleteProject}
                onChangeTaskStatus={handleChangeTaskStatus}
                onEditTask={(task) => setTaskModalState({ open: true, task })}
                onCreateTask={(defaults) =>
                  setTaskModalState({
                    open: true,
                    task: null,
                    defaultProjectId: defaults?.projectId || selectedProject.id,
                    defaultStatus: defaults?.status,
                  })
                }
                onExportNotify={showToast}
              />
            )}

            {activeSection === 'team' && (
              <TeamView
                members={members}
                projects={sortedProjects}
                tasks={sortedTasks}
                canManageTeam={isAdmin}
                onAddMember={() => setMemberModalState({ open: true, member: null })}
                onEditMember={(member) =>
                  setMemberModalState({ open: true, member })
                }
                onDeleteMember={handleRequestDeleteMember}
                onViewMemberTasks={handleJumpToTasksWithMember}
                onExportNotify={showToast}
              />
            )}

            {activeSection === 'catalog' && canEditWork && (
              <TaskCatalogView
                projects={sortedProjects}
                templates={taskCatalog}
                isAdmin={isAdmin}
                needsSyncCount={(() => {
                  const pMap = new Map<string, string>();
                  projects.forEach((p) => {
                    if (p.code?.trim()) pMap.set(p.id, p.code.trim().toUpperCase());
                  });
                  return (
                    projects.filter((p) => !p.code?.trim()).length +
                    tasks.filter(
                      (t) =>
                        !isTaskCodeMatchingProject(
                          t.taskCode,
                          pMap.get(t.projectId)
                        )
                    ).length +
                    projectCatalogTemplates.filter(
                      (c) =>
                        !pMap.has(c.projectId || '') ||
                        !isTaskCodeMatchingProject(
                          c.code,
                          pMap.get(c.projectId || '')
                        )
                    ).length
                  );
                })()}
                onCreateTemplate={(defaultProjectId) =>
                  setTemplateModalState({
                    open: true,
                    template: null,
                    defaultProjectId,
                  })
                }
                onEditTemplate={(template) =>
                  setTemplateModalState({ open: true, template })
                }
                onDeleteTemplate={handleRequestDeleteTaskTemplate}
                onAssignFromTemplate={handleAssignFromTemplate}
                onApplyMasterToProject={(project) =>
                  setApplyTemplatesModalState({
                    open: true,
                    targetProject: project || null,
                  })
                }
                onBootstrapMasterDefaults={handleBootstrapMasterDefaults}
                onBackfillTaskCodes={handleBackfillTaskCodes}
              />
            )}

            {activeSection === 'accounts' && isAdmin && (
              <AccountsView
                users={usersList}
                currentUser={currentUser}
                loading={loadingUsers}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onSendPasswordReset={handleSendUserPasswordReset}
                onDeleteUser={handleRequestDeleteUser}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <TaskModal
        open={taskModalState.open}
        task={taskModalState.task}
        projects={sortedProjects}
        members={members}
        tasks={sortedTasks}
        taskTemplates={projectCatalogTemplates}
        defaultProjectId={taskModalState.defaultProjectId}
        defaultStatus={taskModalState.defaultStatus}
        defaultTaskCode={taskModalState.defaultTaskCode}
        defaultDossierCode={taskModalState.defaultDossierCode}
        defaultTitle={taskModalState.defaultTitle}
        defaultNotes={taskModalState.defaultNotes}
        readOnly={!canEditWork}
        isAdmin={isAdmin}
        onOpenCatalog={() => {
          setTaskModalState({ open: false, task: null });
          handleNavigate('catalog');
        }}
        onClose={() => setTaskModalState({ open: false, task: null })}
        onSave={handleSaveTask}
        onDelete={handleRequestDeleteTask}
      />

      <TaskTemplateModal
        open={templateModalState.open}
        template={templateModalState.template}
        projects={sortedProjects}
        existingTemplates={taskCatalog}
        defaultProjectId={templateModalState.defaultProjectId}
        allowMasterOption={isAdmin}
        onClose={() => setTemplateModalState({ open: false, template: null })}
        onSave={handleSaveTaskTemplate}
      />

      <ApplyTemplatesModal
        open={applyTemplatesModalState.open}
        targetProject={applyTemplatesModalState.targetProject}
        projects={sortedProjects}
        masterTemplates={masterTemplates}
        existingTemplates={projectCatalogTemplates}
        onClose={() =>
          setApplyTemplatesModalState({ open: false, targetProject: null })
        }
        onApply={handleApplyTemplatesToExistingProject}
      />

      <ProjectModal
        open={projectModalState.open}
        project={projectModalState.project}
        members={members}
        existingProjects={sortedProjects}
        masterTemplates={masterTemplates}
        onClose={() => setProjectModalState({ open: false, project: null })}
        onSave={handleSaveProject}
      />

      <MemberModal
        open={memberModalState.open}
        member={memberModalState.member}
        onClose={() => setMemberModalState({ open: false, member: null })}
        onSave={handleSaveMember}
      />

      <ChangePasswordModal
        open={changePasswordOpen}
        userEmail={currentUser.email}
        onClose={() => setChangePasswordOpen(false)}
      />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        tone={confirmState.tone}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={confirmState.onConfirm}
      />

      <ReviewPathModal
        task={reviewPathTask}
        onCancel={() => setReviewPathTask(null)}
        onConfirm={async (dossierPath) => {
          if (!reviewPathTask) return;
          try {
            await updateTaskStatusDoc(
              reviewPathTask.id,
              'Chờ duyệt',
              dossierPath
            );
            setReviewPathTask(null);
            showToast(
              dossierPath
                ? 'Đã lưu đường dẫn hồ sơ và chuyển công việc sang Chờ duyệt.'
                : 'Đã chuyển công việc sang trạng thái Chờ duyệt.'
            );
          } catch (err) {
            showToast(
              extractErrorMessage(
                err,
                'Không thể cập nhật trạng thái và đường dẫn hồ sơ.'
              ),
              'error'
            );
          }
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
            toast.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-slate-200 bg-white text-slate-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 text-slate-400 hover:text-slate-700"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
