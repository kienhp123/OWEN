import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_MASTER_TEMPLATES,
  SAMPLE_DATA,
  SAMPLE_TASK_CATALOG,
} from '../sampleData';
import {
  AuthUser,
  Member,
  Project,
  Task,
  TaskStatus,
  TaskTemplate,
  UserRole,
  WeeklyPlan,
  WeeklyPlanScope,
  WorkspaceData,
} from '../types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  buildGeneralPlanDocId,
  buildMemberPlanDocId,
  formatProjectTaskCode,
  generateId,
  getTodayISO,
  inferLogicalTaskCode,
  inferProjectCode,
  isTaskCodeMatchingProject,
  normalizeCodeSegment,
} from '../utils/formatters';

function trimStr(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

/* -------------------------------------------------------------------------- */
/*                          User Profile & RBAC Helpers                       */
/* -------------------------------------------------------------------------- */

export async function getOrBootstrapUserProfile(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<AuthUser | null> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        role: (data.role as UserRole) || 'viewer',
        active: Boolean(data.active),
        createdAt:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    }

    const normalizedEmail = trimStr(params.email, 160).toLowerCase();
    if (!normalizedEmail) {
      return null;
    }

    const isInitialAdmin =
      normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const role: UserRole = isInitialAdmin ? 'admin' : 'viewer';
    const fallbackName =
      normalizedEmail.split('@')[0] ||
      (isInitialAdmin ? 'Quản trị viên Hoàng Gia' : 'Thành viên');
    const name = trimStr(params.displayName || fallbackName, 120);

    await setDoc(ref, {
      uid: params.uid,
      name,
      email: normalizedEmail,
      role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: params.uid,
      name,
      email: normalizedEmail,
      role,
      active: true,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeUsers(
  onData: (users: AuthUser[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AuthUser[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          email: String(data.email || ''),
          role: (data.role as UserRole) || 'viewer',
          active: Boolean(data.active),
          createdAt:
            typeof data.createdAt?.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : new Date().toISOString(),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

export async function createUserProfileDoc(params: {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
}): Promise<void> {
  const path = `users/${params.uid}`;
  try {
    await setDoc(doc(db, 'users', params.uid), {
      uid: params.uid,
      name: trimStr(params.name, 120),
      email: trimStr(params.email.toLowerCase(), 160),
      role: params.role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfileDoc(
  uid: string,
  updates: { name: string; role: UserRole; active: boolean }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: trimStr(updates.name, 120),
      role: updates.role,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserProfileDoc(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                     Real-Time Workspace Subscriptions                      */
/* -------------------------------------------------------------------------- */

export function subscribeMembers(
  onData: (members: Member[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'members';
  const q = query(collection(db, path), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Member[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          role: String(data.role || ''),
          email: String(data.email || ''),
          color: String(data.color || '#1E40AF'),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

function extractTimestampISO(
  value: unknown,
  hasPendingWrites: boolean,
  fallbackIso?: string
): string | undefined {
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { toDate?: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (hasPendingWrites) {
    return new Date().toISOString();
  }
  return fallbackIso;
}

export function subscribeProjects(
  onData: (projects: Project[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'projects';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Project[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = extractTimestampISO(
          data.createdAt,
          d.metadata.hasPendingWrites
        );
        const updatedAt = extractTimestampISO(
          data.updatedAt,
          d.metadata.hasPendingWrites,
          createdAt
        );
        return {
          id: d.id,
          code: data.code ? String(data.code) : undefined,
          name: String(data.name || ''),
          description: String(data.description || ''),
          startDate: String(data.startDate || ''),
          endDate: String(data.endDate || ''),
          managerId: String(data.managerId || ''),
          createdBy: data.createdBy ? String(data.createdBy) : undefined,
          createdByName: data.createdByName
            ? String(data.createdByName)
            : undefined,
          createdAt,
          updatedAt,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

export function subscribeTasks(
  onData: (tasks: Task[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'tasks';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Task[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = extractTimestampISO(
          data.createdAt,
          d.metadata.hasPendingWrites
        );
        const updatedAt = extractTimestampISO(
          data.updatedAt,
          d.metadata.hasPendingWrites,
          createdAt
        );
        return {
          id: d.id,
          taskCode: data.taskCode ? String(data.taskCode) : undefined,
          dossierCode: data.dossierCode ? String(data.dossierCode) : undefined,
          dossierPath: data.dossierPath ? String(data.dossierPath) : undefined,
          title: String(data.title || ''),
          projectId: String(data.projectId || ''),
          assigneeId: String(data.assigneeId || ''),
          priority: data.priority || 'Trung bình',
          status: data.status || 'Cần làm',
          dueDate: String(data.dueDate || ''),
          notes: String(data.notes || ''),
          createdBy: data.createdBy ? String(data.createdBy) : undefined,
          createdByName: data.createdByName
            ? String(data.createdByName)
            : undefined,
          createdAt,
          updatedAt,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

/* -------------------------------------------------------------------------- */
/*                       Seeding, Import & Reset Helpers                      */
/* -------------------------------------------------------------------------- */

export async function seedSampleDataIfEmpty(
  uid: string,
  createdByName?: string
): Promise<boolean> {
  try {
    const [projSnap, memSnap] = await Promise.all([
      getDocs(collection(db, 'projects')),
      getDocs(collection(db, 'members')),
    ]);

    if (!projSnap.empty || !memSnap.empty) {
      return false;
    }

    await writeWorkspaceToFirestore(uid, SAMPLE_DATA, false, createdByName);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'projects');
  }
}

export async function writeWorkspaceToFirestore(
  uid: string,
  data: WorkspaceData,
  clearExisting = true,
  createdByName?: string
): Promise<void> {
  try {
    if (clearExisting) {
      const [existingTasks, existingProjects, existingMembers] =
        await Promise.all([
          getDocs(collection(db, 'tasks')),
          getDocs(collection(db, 'projects')),
          getDocs(collection(db, 'members')),
        ]);

      const deleteBatch = writeBatch(db);
      existingTasks.docs.forEach((d) => deleteBatch.delete(d.ref));
      existingProjects.docs.forEach((d) => deleteBatch.delete(d.ref));
      existingMembers.docs.forEach((d) => deleteBatch.delete(d.ref));
      await deleteBatch.commit();
    }

    const cleanActorName = trimStr(createdByName || '', 120);

    // Batch 1: Members & Projects MUST commit before Tasks so rules' exists(project) check passes
    const batch1 = writeBatch(db);
    data.members.forEach((m) => {
      batch1.set(doc(db, 'members', m.id), {
        name: trimStr(m.name, 120),
        role: trimStr(m.role, 120),
        email: trimStr(m.email, 160),
        color: /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : '#1E40AF',
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const usedProjectCodes = new Set<string>();
    data.projects.forEach((p) => {
      if (p.code) {
        const clean = normalizeCodeSegment(p.code, 30);
        if (clean) usedProjectCodes.add(clean);
      }
    });

    const projectCodeById = new Map<string, string>();
    data.projects.forEach((p) => {
      const cleanProjCode = p.code
        ? normalizeCodeSegment(p.code, 30)
        : inferProjectCode(p.name, usedProjectCodes);
      projectCodeById.set(p.id, cleanProjCode);
      batch1.set(doc(db, 'projects', p.id), {
        ...(cleanProjCode ? { code: cleanProjCode } : {}),
        name: trimStr(p.name, 200),
        description: trimStr(p.description, 1500),
        startDate: trimStr(p.startDate, 20),
        endDate: trimStr(p.endDate, 20),
        managerId: trimStr(p.managerId, 80),
        createdBy: uid,
        ...(cleanActorName ? { createdByName: cleanActorName } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch1.commit();

    // Batch 2: Tasks referencing committed projects
    const projectIds = new Set(data.projects.map((p) => p.id));
    const usedCodes = new Set<string>();
    data.tasks.forEach((t) => {
      const projCode = projectCodeById.get(t.projectId);
      if (isTaskCodeMatchingProject(t.taskCode, projCode)) {
        usedCodes.add((t.taskCode || '').trim().toUpperCase());
      }
    });
    const batch2 = writeBatch(db);
    data.tasks
      .filter((t) => projectIds.has(t.projectId))
      .forEach((t) => {
        const projCode = projectCodeById.get(t.projectId);
        const cleanCode = isTaskCodeMatchingProject(t.taskCode, projCode)
          ? trimStr(t.taskCode || '', 40).toUpperCase()
          : inferLogicalTaskCode(t.title, usedCodes, projCode);
        const cleanDossierCode = trimStr(t.dossierCode || '', 60);
        const cleanDossierPath = trimStr(t.dossierPath || '', 500);
        batch2.set(doc(db, 'tasks', t.id), {
          taskCode: cleanCode,
          ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
          ...(cleanDossierPath ? { dossierPath: cleanDossierPath } : {}),
          title: trimStr(t.title, 240),
          projectId: trimStr(t.projectId, 128),
          assigneeId: trimStr(t.assigneeId, 128),
          priority: t.priority,
          status: t.status,
          dueDate: trimStr(t.dueDate, 20),
          notes: trimStr(t.notes, 2000),
          createdBy: uid,
          ...(cleanActorName ? { createdByName: cleanActorName } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'workspace');
  }
}

/* -------------------------------------------------------------------------- */
/*                                CRUD Operations                             */
/* -------------------------------------------------------------------------- */

export async function createTaskDoc(
  uid: string,
  payload: Omit<Task, 'id'>,
  createdByName?: string
): Promise<string> {
  const id = generateId('task');
  const path = `tasks/${id}`;
  const cleanActorName = trimStr(createdByName || '', 120);
  const cleanCode = trimStr(payload.taskCode || '', 40).toUpperCase();
  const cleanDossierCode = trimStr(payload.dossierCode || '', 60);
  const cleanDossierPath = trimStr(payload.dossierPath || '', 500);
  try {
    await setDoc(doc(db, 'tasks', id), {
      ...(cleanCode ? { taskCode: cleanCode } : {}),
      ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
      ...(cleanDossierPath ? { dossierPath: cleanDossierPath } : {}),
      title: trimStr(payload.title, 240),
      projectId: trimStr(payload.projectId, 128),
      assigneeId: trimStr(payload.assigneeId, 128),
      priority: payload.priority,
      status: payload.status,
      dueDate: trimStr(payload.dueDate, 20),
      notes: trimStr(payload.notes, 2000),
      createdBy: uid,
      ...(cleanActorName ? { createdByName: cleanActorName } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskDoc(
  taskId: string,
  payload: Omit<Task, 'id'>
): Promise<void> {
  const path = `tasks/${taskId}`;
  const cleanCode = trimStr(payload.taskCode || '', 40).toUpperCase();
  const cleanDossierCode = trimStr(payload.dossierCode || '', 60);
  const cleanDossierPath = trimStr(payload.dossierPath || '', 500);
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      taskCode: cleanCode,
      dossierCode: cleanDossierCode,
      dossierPath: cleanDossierPath,
      title: trimStr(payload.title, 240),
      projectId: trimStr(payload.projectId, 128),
      assigneeId: trimStr(payload.assigneeId, 128),
      priority: payload.priority,
      status: payload.status,
      dueDate: trimStr(payload.dueDate, 20),
      notes: trimStr(payload.notes, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTaskStatusDoc(
  taskId: string,
  status: TaskStatus,
  dossierPath?: string
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      status,
      ...(dossierPath !== undefined
        ? { dossierPath: trimStr(dossierPath, 500) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskDoc(taskId: string): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CreateProjectTemplateOption {
  code: string;
  dossierCode?: string;
  title: string;
  notes: string;
}

export async function createProjectDoc(
  uid: string,
  payload: Omit<Project, 'id'>,
  createdByName?: string,
  options?: {
    templates?: CreateProjectTemplateOption[];
    createInitialTasks?: boolean;
  }
): Promise<string> {
  const id = generateId('proj');
  const path = `projects/${id}`;
  const cleanActorName = trimStr(createdByName || '', 120);
  const cleanCode = normalizeCodeSegment(payload.code || '', 30);
  try {
    const batch1 = writeBatch(db);
    batch1.set(doc(db, 'projects', id), {
      ...(cleanCode ? { code: cleanCode } : {}),
      name: trimStr(payload.name, 200),
      description: trimStr(payload.description, 1500),
      startDate: trimStr(payload.startDate, 20),
      endDate: trimStr(payload.endDate, 20),
      managerId: trimStr(payload.managerId, 80),
      createdBy: uid,
      ...(cleanActorName ? { createdByName: cleanActorName } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const selectedTemplates = options?.templates || [];
    const generatedCodes: string[] = [];
    const usedCodes = new Set<string>();
    const safeSlug =
      (cleanCode || id)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 24) || 'proj';

    if (selectedTemplates.length > 0) {
      selectedTemplates.forEach((tpl, idx) => {
        const tplCode = formatProjectTaskCode(
          cleanCode,
          tpl.code,
          idx + 1,
          usedCodes
        );
        const cleanDossierCode = trimStr(tpl.dossierCode || '', 60);
        generatedCodes.push(tplCode);
        const tplId = `tpl-${safeSlug}-${Date.now().toString(36)}-${idx + 1}`;
        batch1.set(doc(db, 'taskCatalog', tplId), {
          projectId: id,
          code: tplCode,
          ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
          title: trimStr(tpl.title, 240),
          notes: trimStr(tpl.notes, 2000),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    await batch1.commit();

    if (selectedTemplates.length > 0 && options?.createInitialTasks) {
      const batch2 = writeBatch(db);
      selectedTemplates.forEach((tpl, idx) => {
        const tplCode =
          generatedCodes[idx] ||
          formatProjectTaskCode(cleanCode, tpl.code, idx + 1);
        const cleanDossierCode = trimStr(tpl.dossierCode || '', 60);
        const taskId = generateId('task');
        batch2.set(doc(db, 'tasks', taskId), {
          taskCode: tplCode,
          ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
          title: trimStr(tpl.title, 240),
          projectId: id,
          assigneeId: trimStr(payload.managerId, 80) || '',
          priority: 'Trung bình',
          status: 'Cần làm',
          dueDate: trimStr(
            payload.endDate || payload.startDate || getTodayISO(),
            20
          ),
          notes: trimStr(tpl.notes, 2000),
          createdBy: uid,
          ...(cleanActorName ? { createdByName: cleanActorName } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch2.commit();
    }

    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectDoc(
  projectId: string,
  payload: Omit<Project, 'id'>
): Promise<void> {
  const path = `projects/${projectId}`;
  const cleanCode = normalizeCodeSegment(payload.code || '', 30);
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      code: cleanCode,
      name: trimStr(payload.name, 200),
      description: trimStr(payload.description, 1500),
      startDate: trimStr(payload.startDate, 20),
      endDate: trimStr(payload.endDate, 20),
      managerId: trimStr(payload.managerId, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectAndTasksDoc(
  projectId: string,
  projectTaskIds: string[]
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const batch = writeBatch(db);
    projectTaskIds.forEach((tid) => batch.delete(doc(db, 'tasks', tid)));
    batch.delete(doc(db, 'projects', projectId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createMemberDoc(
  uid: string,
  payload: Omit<Member, 'id'>
): Promise<string> {
  const id = generateId('mem');
  const path = `members/${id}`;
  try {
    await setDoc(doc(db, 'members', id), {
      name: trimStr(payload.name, 120),
      role: trimStr(payload.role, 120),
      email: trimStr(payload.email, 160),
      color: /^#[0-9a-fA-F]{6}$/.test(payload.color) ? payload.color : '#1E40AF',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemberDoc(
  memberId: string,
  payload: Omit<Member, 'id'>
): Promise<void> {
  const path = `members/${memberId}`;
  try {
    await updateDoc(doc(db, 'members', memberId), {
      name: trimStr(payload.name, 120),
      role: trimStr(payload.role, 120),
      email: trimStr(payload.email, 160),
      color: /^#[0-9a-fA-F]{6}$/.test(payload.color) ? payload.color : '#1E40AF',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemberDoc(memberId: string): Promise<void> {
  const path = `members/${memberId}`;
  try {
    await deleteDoc(doc(db, 'members', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                      User Activity Notification Watermark                  */
/* -------------------------------------------------------------------------- */

export async function getNotificationLastSeenAt(
  uid: string
): Promise<string | null> {
  const path = `users/${uid}/preferences/notifications`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'notifications'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.lastSeenAt?.toDate === 'function'
      ? data.lastSeenAt.toDate().toISOString()
      : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function markNotificationsSeen(uid: string): Promise<string> {
  const path = `users/${uid}/preferences/notifications`;
  try {
    await setDoc(doc(db, 'users', uid, 'preferences', 'notifications'), {
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return new Date().toISOString();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/* -------------------------------------------------------------------------- */
/*                         Admin Task Catalog & Backfill                      */
/* -------------------------------------------------------------------------- */

export function subscribeTaskCatalog(
  onData: (templates: TaskTemplate[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'taskCatalog';
  const q = query(collection(db, path), orderBy('code', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: TaskTemplate[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId || ''),
          code: String(data.code || ''),
          dossierCode: data.dossierCode ? String(data.dossierCode) : undefined,
          title: String(data.title || ''),
          notes: String(data.notes || ''),
          createdAt:
            typeof data.createdAt?.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : undefined,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

export async function createTaskTemplateDoc(
  uid: string,
  payload: Omit<TaskTemplate, 'id' | 'createdAt'>
): Promise<string> {
  const id = generateId('tpl');
  const path = `taskCatalog/${id}`;
  const cleanDossierCode = trimStr(payload.dossierCode || '', 60);
  try {
    await setDoc(doc(db, 'taskCatalog', id), {
      projectId: trimStr(payload.projectId || '', 128),
      code: trimStr(payload.code, 40).toUpperCase(),
      ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
      title: trimStr(payload.title, 240),
      notes: trimStr(payload.notes, 2000),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskTemplateDoc(
  templateId: string,
  payload: Omit<TaskTemplate, 'id' | 'createdAt'>
): Promise<void> {
  const path = `taskCatalog/${templateId}`;
  try {
    await updateDoc(doc(db, 'taskCatalog', templateId), {
      projectId: trimStr(payload.projectId || '', 128),
      code: trimStr(payload.code, 40).toUpperCase(),
      dossierCode: trimStr(payload.dossierCode || '', 60),
      title: trimStr(payload.title, 240),
      notes: trimStr(payload.notes, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskTemplateDoc(templateId: string): Promise<void> {
  const path = `taskCatalog/${templateId}`;
  try {
    await deleteDoc(doc(db, 'taskCatalog', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bootstrapMasterTemplatesIfEmpty(
  uid: string
): Promise<number> {
  try {
    const snap = await getDocs(collection(db, 'taskCatalog'));
    const masterItems = snap.docs.filter((d) => {
      const data = d.data();
      return !data.projectId || String(data.projectId).trim() === '';
    });

    if (masterItems.length > 0) {
      return 0;
    }

    const batch = writeBatch(db);
    DEFAULT_MASTER_TEMPLATES.forEach((tpl, idx) => {
      const id = `tpl-master-${String(idx + 1).padStart(2, '0')}`;
      batch.set(doc(db, 'taskCatalog', id), {
        projectId: '',
        code: trimStr(tpl.code, 40).toUpperCase(),
        title: trimStr(tpl.title, 240),
        notes: trimStr(tpl.notes, 2000),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return DEFAULT_MASTER_TEMPLATES.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'taskCatalog');
  }
}

export async function applyMasterTemplatesToProject(
  uid: string,
  project: Project,
  selectedTemplates: CreateProjectTemplateOption[],
  existingProjectTemplates: TaskTemplate[],
  existingProjectTasks: Task[],
  createInitialTasks = true,
  createdByName?: string
): Promise<number> {
  if (selectedTemplates.length === 0) return 0;

  const cleanCode = normalizeCodeSegment(project.code || '', 30);
  const usedCodes = new Set<string>();
  existingProjectTemplates.forEach((t) => {
    if (t.code) usedCodes.add(t.code.trim().toUpperCase());
  });
  existingProjectTasks.forEach((t) => {
    if (t.taskCode) usedCodes.add(t.taskCode.trim().toUpperCase());
  });

  try {
    const cleanActorName = trimStr(createdByName || '', 120);
    const batch1 = writeBatch(db);
    const generatedCodes: string[] = [];
    const safeSlug =
      (cleanCode || project.id)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 24) || 'proj';

    selectedTemplates.forEach((tpl, idx) => {
      const tplCode = formatProjectTaskCode(
        cleanCode,
        tpl.code,
        idx + 1,
        usedCodes
      );
      const cleanDossierCode = trimStr(tpl.dossierCode || '', 60);
      generatedCodes.push(tplCode);
      const tplId = `tpl-${safeSlug}-${Date.now().toString(36)}-${idx + 1}`;
      batch1.set(doc(db, 'taskCatalog', tplId), {
        projectId: project.id,
        code: tplCode,
        ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
        title: trimStr(tpl.title, 240),
        notes: trimStr(tpl.notes, 2000),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch1.commit();

    if (createInitialTasks) {
      const batch2 = writeBatch(db);
      selectedTemplates.forEach((tpl, idx) => {
        const tplCode =
          generatedCodes[idx] ||
          formatProjectTaskCode(cleanCode, tpl.code, idx + 1);
        const cleanDossierCode = trimStr(tpl.dossierCode || '', 60);
        const taskId = generateId('task');
        batch2.set(doc(db, 'tasks', taskId), {
          taskCode: tplCode,
          ...(cleanDossierCode ? { dossierCode: cleanDossierCode } : {}),
          title: trimStr(tpl.title, 240),
          projectId: project.id,
          assigneeId: trimStr(project.managerId, 80) || '',
          priority: 'Trung bình',
          status: 'Cần làm',
          dueDate: trimStr(
            project.endDate || project.startDate || getTodayISO(),
            20
          ),
          notes: trimStr(tpl.notes, 2000),
          createdBy: uid,
          ...(cleanActorName ? { createdByName: cleanActorName } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch2.commit();
    }

    return selectedTemplates.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'taskCatalog');
  }
}

export async function syncCatalogAndTaskCodes(
  uid: string,
  currentProjects: Project[],
  currentTasks: Task[]
): Promise<{
  updatedProjects: number;
  updatedTasks: number;
  updatedCatalog: number;
}> {
  try {
    const batch = writeBatch(db);
    let updatedProjects = 0;
    let updatedTasks = 0;
    let updatedCatalog = 0;

    // 1. Ensure every project has a clean, unique project code
    const usedProjectCodes = new Set<string>();
    currentProjects.forEach((p) => {
      const clean = normalizeCodeSegment(p.code || '', 30);
      if (clean) usedProjectCodes.add(clean);
    });

    const projectCodeById = new Map<string, string>();
    currentProjects.forEach((p) => {
      const existingCode = normalizeCodeSegment(p.code || '', 30);
      if (existingCode) {
        projectCodeById.set(p.id, existingCode);
        return;
      }
      const nextProjCode = inferProjectCode(p.name, usedProjectCodes);
      projectCodeById.set(p.id, nextProjCode);
      batch.update(doc(db, 'projects', p.id), {
        code: nextProjCode,
        updatedAt: serverTimestamp(),
      });
      updatedProjects += 1;
    });

    // 2. Ensure every task has a taskCode prefixed by its project's code
    const usedTaskCodes = new Set<string>();
    currentTasks.forEach((t) => {
      const projCode = projectCodeById.get(t.projectId);
      if (isTaskCodeMatchingProject(t.taskCode, projCode)) {
        usedTaskCodes.add((t.taskCode || '').trim().toUpperCase());
      }
    });

    const resolvedTaskCodeById = new Map<string, string>();
    const taskInfoByTitle = new Map<string, { projectId: string; code: string }>();

    currentTasks.forEach((t) => {
      const projCode = projectCodeById.get(t.projectId);
      const currentCode = (t.taskCode || '').trim().toUpperCase();
      let finalCode = currentCode;

      if (!isTaskCodeMatchingProject(currentCode, projCode)) {
        finalCode = inferLogicalTaskCode(t.title, usedTaskCodes, projCode);
        batch.update(doc(db, 'tasks', t.id), {
          taskCode: finalCode,
          updatedAt: serverTimestamp(),
        });
        updatedTasks += 1;
      }

      resolvedTaskCodeById.set(t.id, finalCode);
      taskInfoByTitle.set(t.title.trim().toLowerCase(), {
        projectId: t.projectId,
        code: finalCode,
      });
    });

    // 3. Ensure project-scoped taskCatalog entries use project-prefixed codes (skip shared master templates where projectId == '')
    const catalogSnap = await getDocs(collection(db, 'taskCatalog'));
    const projectCatalogDocs = catalogSnap.docs.filter((d) => {
      const pid = String(d.data().projectId || '').trim();
      return pid !== '';
    });

    if (projectCatalogDocs.length === 0) {
      const entries =
        currentTasks.length > 0
          ? currentTasks.map((t) => ({
              projectId: t.projectId,
              code: resolvedTaskCodeById.get(t.id) || '',
              title: t.title,
              notes: t.notes || '',
            }))
          : SAMPLE_TASK_CATALOG;

      const seenCatalogKeys = new Set<string>();
      entries.forEach((entry, idx) => {
        const cleanCode = trimStr(entry.code, 40).toUpperCase();
        const targetProjectId = entry.projectId || currentProjects[0]?.id || '';
        const dedupKey = `${targetProjectId}::${cleanCode}`;
        if (!cleanCode || !targetProjectId || seenCatalogKeys.has(dedupKey)) return;
        seenCatalogKeys.add(dedupKey);
        const tplId = `tpl-${cleanCode.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}-${idx + 1}`;
        batch.set(doc(db, 'taskCatalog', tplId), {
          projectId: trimStr(targetProjectId, 128),
          code: cleanCode,
          title: trimStr(entry.title, 240),
          notes: trimStr(entry.notes, 2000),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        updatedCatalog += 1;
      });
    } else {
      const usedCatalogCodes = new Set<string>();
      projectCatalogDocs.forEach((d) => {
        const data = d.data();
        const pid = String(data.projectId || '');
        const code = String(data.code || '').trim().toUpperCase();
        const projCode = projectCodeById.get(pid);
        if (pid && projectCodeById.has(pid) && isTaskCodeMatchingProject(code, projCode)) {
          usedCatalogCodes.add(code);
        }
      });

      projectCatalogDocs.forEach((d) => {
        const data = d.data();
        const existingPid = String(data.projectId || '');
        const existingCode = String(data.code || '').trim().toUpperCase();
        const tplTitle = String(data.title || '').trim();
        const matchedTask = taskInfoByTitle.get(tplTitle.toLowerCase());

        const targetProjectId =
          existingPid && projectCodeById.has(existingPid)
            ? existingPid
            : matchedTask?.projectId || currentProjects[0]?.id || '';

        if (!targetProjectId) return;

        const targetProjCode = projectCodeById.get(targetProjectId) || '';
        if (
          existingPid === targetProjectId &&
          isTaskCodeMatchingProject(existingCode, targetProjCode)
        ) {
          return;
        }

        let nextCode = '';
        if (
          matchedTask &&
          matchedTask.projectId === targetProjectId &&
          isTaskCodeMatchingProject(matchedTask.code, targetProjCode) &&
          !usedCatalogCodes.has(matchedTask.code)
        ) {
          nextCode = matchedTask.code;
          usedCatalogCodes.add(nextCode);
        } else {
          nextCode = inferLogicalTaskCode(tplTitle, usedCatalogCodes, targetProjCode);
        }

        batch.update(doc(db, 'taskCatalog', d.id), {
          projectId: targetProjectId,
          code: nextCode,
          updatedAt: serverTimestamp(),
        });
        updatedCatalog += 1;
      });
    }

    if (updatedProjects > 0 || updatedTasks > 0 || updatedCatalog > 0) {
      await batch.commit();
    }

    return { updatedProjects, updatedTasks, updatedCatalog };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'taskCatalog');
  }
}

/* -------------------------------------------------------------------------- */
/*                               Weekly Plans                                 */
/* -------------------------------------------------------------------------- */

function mapWeeklyPlanDoc(id: string, data: Record<string, unknown>): WeeklyPlan {
  const createdAt =
    data.createdAt && typeof (data.createdAt as { toDate?: () => Date }).toDate === 'function'
      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
      : undefined;
  const updatedAt =
    data.updatedAt && typeof (data.updatedAt as { toDate?: () => Date }).toDate === 'function'
      ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
      : undefined;

  return {
    id,
    scope: (data.scope === 'general' ? 'general' : 'member') as WeeklyPlanScope,
    weekKey: String(data.weekKey || ''),
    memberId: String(data.memberId || ''),
    ownerEmail: String(data.ownerEmail || ''),
    focus: String(data.focus || ''),
    goals: String(data.goals || ''),
    blockers: String(data.blockers || ''),
    updatedBy: String(data.updatedBy || ''),
    updatedByName: data.updatedByName ? String(data.updatedByName) : undefined,
    createdAt,
    updatedAt,
  };
}

export function subscribeWeeklyPlansForWeek(
  weekKey: string,
  onData: (plans: WeeklyPlan[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'weeklyPlans';
  const q = query(
    collection(db, path),
    where('weekKey', '==', weekKey),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapWeeklyPlanDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
        else throw e;
      }
    }
  );
}

export async function saveGeneralWeeklyPlanDoc(params: {
  weekKey: string;
  focus: string;
  goals: string;
  blockers: string;
  updatedBy: string;
  updatedByName: string;
}): Promise<void> {
  const docId = buildGeneralPlanDocId(params.weekKey);
  const path = `weeklyPlans/${docId}`;
  const ref = doc(db, 'weeklyPlans', docId);
  try {
    const existingSnap = await getDoc(ref);
    const sharedFields = {
      ownerEmail: '',
      focus: trimStr(params.focus, 1500),
      goals: trimStr(params.goals, 1500),
      blockers: trimStr(params.blockers, 1500),
      updatedBy: trimStr(params.updatedBy, 128),
      updatedByName: trimStr(params.updatedByName, 120),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, sharedFields);
    } else {
      await setDoc(ref, {
        scope: 'general',
        weekKey: params.weekKey,
        memberId: '',
        ...sharedFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMemberWeeklyPlanDoc(params: {
  weekKey: string;
  memberId: string;
  ownerEmail: string;
  focus: string;
  goals: string;
  blockers: string;
  updatedBy: string;
  updatedByName: string;
}): Promise<void> {
  const docId = buildMemberPlanDocId(params.memberId, params.weekKey);
  const path = `weeklyPlans/${docId}`;
  const ref = doc(db, 'weeklyPlans', docId);
  try {
    const existingSnap = await getDoc(ref);
    const sharedFields = {
      ownerEmail: trimStr(params.ownerEmail, 160).toLowerCase(),
      focus: trimStr(params.focus, 1500),
      goals: trimStr(params.goals, 1500),
      blockers: trimStr(params.blockers, 1500),
      updatedBy: trimStr(params.updatedBy, 128),
      updatedByName: trimStr(params.updatedByName, 120),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, sharedFields);
    } else {
      await setDoc(ref, {
        scope: 'member',
        weekKey: params.weekKey,
        memberId: trimStr(params.memberId, 128),
        ...sharedFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
